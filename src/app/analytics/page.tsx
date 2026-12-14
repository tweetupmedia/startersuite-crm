import Link from "next/link";
import type { Metadata } from "next";
import { withTenant } from "@/db/client";
import { getSession } from "@/lib/session";
import { getAnalytics, RANGES, type RangeKey } from "@/lib/data/analytics";
import { listUsers } from "@/lib/data/records";
import { OPPORTUNITY_STAGES } from "@/lib/objects";
import { fmtCurrency, fmtPercent } from "@/lib/format";
import { Card } from "@/components/ui";
import { ForecastStack, RevenueTrend, StageBars } from "@/components/analytics/Charts";
import { AnalyticsFilters } from "@/components/analytics/AnalyticsFilters";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Revenue Analytics" };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const range = (RANGES.some((r) => r.key === sp.range) ? sp.range : "this_year") as RangeKey;
  const session = await getSession();
  const { a, users } = await withTenant(session, async (tx) => {
    const users = await listUsers(tx);
    const owner = users.some((u) => u.id === sp.owner) ? sp.owner! : null;
    return { a: await getAnalytics(tx, range, owner), users };
  });
  const k = a.kpis;
  const stageLabel = (s: string) => OPPORTUNITY_STAGES.find((o) => o.value === s)?.label ?? s;

  const tiles = [
    { label: "Closed won", value: fmtCurrency(k.wonAmount), sub: `${k.wonCount} deals` },
    { label: "Open pipeline", value: fmtCurrency(k.openAmount), sub: `${k.openCount} deals` },
    { label: "Weighted pipeline", value: fmtCurrency(k.weightedAmount), sub: "amount × probability" },
    { label: "Win rate", value: fmtPercent(k.winRate, true), sub: "won ÷ closed" },
    { label: "Average deal", value: fmtCurrency(k.avgDeal), sub: "closed won" },
    { label: "Sales cycle", value: `${k.avgCycleDays} days`, sub: "created → won" },
  ];

  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">Analytics</p>
          <h1 className="text-lg font-semibold">Revenue Analytics</h1>
          <p className="text-xs text-slate-500">Rolled up across Price Book Entries → Line Items → Opportunities → Accounts, by close date.</p>
        </div>
        <AnalyticsFilters range={range} owner={sp.owner ?? ""} users={users.map((u) => ({ id: u.id, name: u.name }))} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-lg border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs text-slate-500">{t.label}</p>
            <p className="mt-1 text-xl font-semibold tabular">{t.value}</p>
            <p className="text-[11.5px] text-slate-400">{t.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Revenue trend by close month"><RevenueTrend data={a.monthly} /></Card>
        <Card title="Forecast: next 6 months by category"><ForecastStack data={a.forecast} /></Card>
        <Card title="Open pipeline by stage">
          {a.byStage.length ? <StageBars data={a.byStage.map((s) => ({ label: stageLabel(s.stage), amount: s.amount, deals: s.deals }))} />
            : <p className="py-10 text-center text-sm text-slate-500">No open deals close in this range.</p>}
        </Card>
        <Card title="Sales performance" bodyClassName="p-0">
          <table className="w-full text-[13px]">
            <thead><tr className="border-b border-slate-100 text-left text-xs text-slate-500">
              <th className="px-4 py-2 font-medium">Rep</th><th className="px-2 text-right font-medium">Won</th><th className="px-2 text-right font-medium">Deals</th>
              <th className="px-2 text-right font-medium">Win rate</th><th className="px-2 text-right font-medium">Open</th><th className="px-4 text-right font-medium">Activities</th>
            </tr></thead>
            <tbody>
              {a.performance.map((p) => (
                <tr key={p.id} className="border-b border-slate-50">
                  <td className="px-4 py-2"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />{p.name}</span></td>
                  <td className="px-2 text-right font-medium tabular">{fmtCurrency(p.wonAmount)}</td>
                  <td className="px-2 text-right tabular">{p.wonCount}/{p.wonCount + p.lostCount}</td>
                  <td className="px-2 text-right tabular">{fmtPercent(p.winRate, true)}</td>
                  <td className="px-2 text-right tabular">{fmtCurrency(p.openAmount)}</td>
                  <td className="px-4 text-right tabular">{p.activities}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Top accounts by revenue, by industry" bodyClassName="p-0">
          <RollupTable
            head={["Account", "Deals", "Revenue"]}
            rows={a.topAccounts.map((r) => ({
              kind: r.isGrandTotal ? "grand" : r.isSubtotal ? "sub" : "detail",
              label: r.isGrandTotal ? "Grand total" : r.isSubtotal ? `${r.industry} subtotal` : r.accountName ?? "",
              href: !r.isSubtotal && !r.isGrandTotal && r.accountId ? `/accounts/${r.accountId}` : undefined,
              cells: [String(r.deals), fmtCurrency(r.revenue)],
            }))}
            empty="No closed-won revenue in this range."
          />
        </Card>
        <Card title="Revenue by product family" bodyClassName="p-0">
          <RollupTable
            head={["Product", "Units", "Revenue"]}
            rows={a.byProduct.map((r) => ({
              kind: r.isGrandTotal ? "grand" : r.isSubtotal ? "sub" : "detail",
              label: r.isGrandTotal ? "Grand total" : r.isSubtotal ? `${r.family} subtotal` : r.product ?? "",
              cells: [String(r.units), fmtCurrency(r.revenue)],
            }))}
            empty="No product revenue in this range."
          />
        </Card>
      </div>
    </div>
  );
}

function RollupTable({ head, rows, empty }: {
  head: string[]; rows: { kind: "detail" | "sub" | "grand"; label: string; href?: string; cells: string[] }[]; empty: string;
}) {
  if (!rows.length) return <p className="px-4 py-10 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <table className="w-full text-[13px]">
      <thead><tr className="border-b border-slate-100 text-left text-xs text-slate-500">
        {head.map((h, i) => <th key={h} className={cn("py-2 font-medium", i === 0 ? "px-4" : "px-4 text-right")}>{h}</th>)}
      </tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className={cn("border-b border-slate-50", r.kind === "sub" && "bg-slate-50 font-medium", r.kind === "grand" && "bg-slate-100 font-semibold")}>
            <td className={cn("px-4 py-1.5", r.kind === "detail" && "pl-7")}>
              {r.href ? <Link href={r.href} className="text-brand-700 hover:underline">{r.label}</Link> : r.label}
            </td>
            {r.cells.map((c, j) => <td key={j} className="px-4 text-right tabular">{c}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
