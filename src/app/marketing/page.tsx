import Link from "next/link";
import type { Metadata } from "next";
import { withTenant } from "@/db/client";
import { getSession } from "@/lib/session";
import { RANGES, type RangeKey } from "@/lib/data/analytics";
import { getMarketingReport } from "@/lib/data/marketing";
import { CAMPAIGN_STATUSES } from "@/lib/objects";
import { fmtCurrency, fmtPercent } from "@/lib/format";
import { Badge, Card } from "@/components/ui";
import { LeadTrend } from "@/components/analytics/Charts";
import { RangePicker } from "@/components/analytics/RangePicker";
import { cn } from "@/lib/cn";
import { encodeFilters } from "@/lib/filters";

export const metadata: Metadata = { title: "What Converts" };

const pct = (v: number | null) => (v == null ? "–" : fmtPercent(v, true));
const money = (v: number | null) => (v == null ? "–" : fmtCurrency(v));
const times = (v: number | null) => (v == null ? "–" : `${v.toFixed(1)}×`);

export default async function MarketingReportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const range = (RANGES.some((r) => r.key === sp.range) ? sp.range : "this_quarter") as RangeKey;
  const session = await getSession();
  const r = await withTenant(session, (tx) => getMarketingReport(tx, range));
  const t = r.totals;

  const tiles = [
    { label: "New leads", value: t.leads.toLocaleString(), sub: `${t.campaignLeads.toLocaleString()} from campaigns` },
    { label: "Lead conversion", value: pct(t.convertRate), sub: `${t.converted} converted to deals` },
    { label: "People reached", value: t.members.toLocaleString(), sub: `${pct(t.responseRate)} responded` },
    { label: "Campaign pipeline", value: fmtCurrency(t.pipeline), sub: "open deals from campaigns" },
    { label: "Campaign revenue", value: fmtCurrency(t.won), sub: "closed won in range" },
    { label: "Cost per lead", value: money(t.costPerLead), sub: `${fmtCurrency(t.spend)} spend · ${times(t.roi)} return` },
  ];

  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">Marketing</p>
          <h1 className="text-lg font-semibold">What Converts</h1>
          <p className="text-xs text-slate-500">Leads and deals attributed to their source campaign and lead source. Spend is each campaign&apos;s actual cost, or its budget when no cost is entered.</p>
        </div>
        <RangePicker range={range} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((x) => (
          <div key={x.label} className="rounded-lg border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs text-slate-500">{x.label}</p>
            <p className="mt-1 text-xl font-semibold tabular">{x.value}</p>
            <p className="text-[11.5px] text-slate-400">{x.sub}</p>
          </div>
        ))}
      </div>

      <Card title="Campaign scoreboard" bodyClassName="p-0 overflow-x-auto">
        {r.byCampaign.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500">
            No campaigns ran in this range. <Link href="/campaigns" className="text-brand-700 hover:underline">Create a campaign</Link> and tag leads with it.
          </p>
        ) : (
          <table className="w-full min-w-[960px] text-[13px]">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                <th className="px-4 py-2 font-medium">Campaign</th>
                {["Reached", "Responded", "Leads", "Converted", "Deals", "Pipeline", "Won", "Spend", "Cost / lead", "Return"].map((h) => (
                  <th key={h} className="px-2 py-2 text-right font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.byCampaign.map((c) => {
                const st = CAMPAIGN_STATUSES.find((s) => s.value === c.status);
                return (
                  <tr key={c.id} className="border-b border-slate-50 hover:bg-slate-50">
                    <td className="px-4 py-2">
                      <Link href={`/campaigns/${c.id}`} className="font-medium text-brand-700 hover:underline">{c.name}</Link>
                      <span className="ml-2 text-xs text-slate-500">{c.channel}</span>
                      {st && <Badge tone={st.tone} className="ml-2">{st.label}</Badge>}
                    </td>
                    <td className="px-2 text-right tabular">{c.members.toLocaleString()}</td>
                    <td className="px-2 text-right tabular">{pct(c.responseRate)}</td>
                    <td className="px-2 text-right tabular">{c.leads}</td>
                    <td className="px-2 text-right tabular">{c.converted}</td>
                    <td className="px-2 text-right tabular">{c.opportunities}</td>
                    <td className="px-2 text-right tabular">{fmtCurrency(c.pipeline)}</td>
                    <td className="px-2 text-right font-medium tabular">{fmtCurrency(c.won)}</td>
                    <td className="px-2 text-right tabular">{c.cost ? fmtCurrency(c.cost) : "–"}</td>
                    <td className="px-2 text-right tabular">{money(c.costPerLead)}</td>
                    <td className={cn("px-4 text-right tabular", c.roi != null && (c.roi >= 1 ? "text-emerald-700" : "text-rose-600"))}>{times(c.roi)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Lead source funnel" bodyClassName="p-0">
          {r.bySource.length === 0 ? <p className="px-4 py-10 text-center text-sm text-slate-500">No new leads in this range.</p> : (
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                  <th className="px-4 py-2 font-medium">Source</th>
                  <th className="px-2 text-right font-medium">Leads</th>
                  <th className="px-2 text-right font-medium">Qualified</th>
                  <th className="px-2 text-right font-medium">Converted</th>
                  <th className="px-2 text-right font-medium">Won</th>
                  <th className="px-4 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {r.bySource.map((s) => (
                  <tr key={s.source} className="border-b border-slate-50">
                    <td className="px-4 py-2 font-medium">
                      <Link href={s.source === "Unknown" ? `/leads?f=${encodeFilters([{ field: "source", op: "is_empty" }])}` : `/leads?f=${encodeFilters([{ field: "source", op: "eq", value: s.source }])}`} className="hover:underline">{s.source}</Link>
                    </td>
                    <td className="px-2 text-right tabular">{s.leads}</td>
                    <td className="px-2 text-right tabular">{s.qualified} <span className="text-xs text-slate-400">{pct(s.qualifyRate)}</span></td>
                    <td className="px-2 text-right tabular">{s.converted} <span className="text-xs text-slate-400">{pct(s.convertRate)}</span></td>
                    <td className="px-2 text-right tabular">{s.wonDeals}</td>
                    <td className="px-4 text-right font-medium tabular">{fmtCurrency(s.won)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="New leads by month"><LeadTrend data={r.monthly} /></Card>
      </div>
    </div>
  );
}
