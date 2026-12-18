import Link from "next/link";
import { withTenant } from "@/db/client";
import { getSession } from "@/lib/session";
import { getHomeSummary } from "@/lib/data/analytics";
import { OBJECTS, OPPORTUNITY_STAGES, optionTone } from "@/lib/objects";
import { getRecord, getFields } from "@/lib/data/records";
import { fmtCurrency, fmtDate, fmtRelative } from "@/lib/format";
import { Badge, Card } from "@/components/ui";
import { ObjectIcon } from "@/components/records/ObjectIcon";
import { TaskCheckbox } from "@/components/home/TaskCheckbox";
import type { CrmObject } from "@/db/schema";

export default async function HomePage() {
  const session = await getSession();
  const { summary, recent } = await withTenant(session, async (tx) => {
    const summary = await getHomeSummary(tx, session.userId);
    const recent = [];
    for (const r of summary.recent) {
      const obj = OBJECTS[r.objectType as CrmObject];
      const rec = await getRecord(tx, obj, await getFields(tx, obj), r.recordId);
      if (rec) recent.push({ object: obj.key, slug: obj.slug, id: rec.id, name: rec.name, label: obj.label });
    }
    return { summary, recent };
  });
  const stageField = OBJECTS.opportunity.fields.find((f) => f.key === "stage")!;
  const first = session.userName.split(" ")[0];
  const tiles = [
    { label: "My open pipeline", value: fmtCurrency(summary.openAmount), sub: `${summary.openCount} deals`, href: "/pipeline" },
    { label: "Won this quarter", value: fmtCurrency(summary.wonQtd), sub: "closed won, my deals", href: "/analytics?range=this_quarter" },
    { label: "Past close date", value: String(summary.overdue), sub: "open deals to update", href: "/opportunities?view=mine" },
    { label: "Leads to work", value: String(summary.leadsToWork), sub: "new or working", href: "/leads?view=mine" },
    { label: "Active campaigns", value: String(summary.activeCampaigns), sub: `${summary.repliesThisWeek} replies in the last 7 days`, href: "/campaigns" },
  ];
  return (
    <div className="space-y-4 p-5">
      <div>
        <h1 className="text-lg font-semibold">Good to see you, {first}</h1>
        <p className="text-xs text-slate-500">{session.orgName} · here&apos;s what needs your attention today.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="rounded-lg border border-slate-200 bg-white px-4 py-3 hover:border-brand-300">
            <p className="text-xs text-slate-500">{t.label}</p>
            <p className="mt-1 text-xl font-semibold tabular">{t.value}</p>
            <p className="text-[11.5px] text-slate-400">{t.sub}</p>
          </Link>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="My tasks & upcoming events" className="lg:col-span-1" bodyClassName="p-0">
          {summary.tasks.length === 0 ? <p className="px-4 py-6 text-center text-xs text-slate-500">You&apos;re all caught up.</p> : (
            <ul>
              {summary.tasks.map((t) => (
                <li key={t.id} className="flex items-start gap-2.5 border-b border-slate-100 px-4 py-2.5 last:border-b-0">
                  {t.type === "task" ? <TaskCheckbox id={t.id} /> : <span className="mt-1 h-2 w-2 rounded-full bg-violet-500" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{t.subject}</p>
                    <p className="text-xs text-slate-500">
                      <Link href={t.href} className="text-brand-700 hover:underline">{t.relatedName}</Link> ·{" "}
                      <span className={new Date(t.due) < new Date() ? "font-medium text-rose-600" : ""}>{fmtRelative(t.due)}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="My deals closing next" className="lg:col-span-1" bodyClassName="p-0">
          <ul>
            {summary.closing.map((o) => (
              <li key={o.id} className="border-b border-slate-100 px-4 py-2.5 last:border-b-0">
                <div className="flex items-center justify-between gap-2">
                  <Link href={`/opportunities/${o.id}`} className="truncate text-[13px] font-medium text-brand-700 hover:underline">{o.name}</Link>
                  <span className="text-[13px] font-medium tabular">{fmtCurrency(o.amount)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                  <span>{o.accountName} · {fmtDate(o.closeDate)}</span>
                  <Badge tone={optionTone(stageField, o.stage)}>{OPPORTUNITY_STAGES.find((s) => s.value === o.stage)?.label}</Badge>
                </div>
              </li>
            ))}
            {summary.closing.length === 0 && <li className="px-4 py-6 text-center text-xs text-slate-500">No open deals.</li>}
          </ul>
        </Card>
        <Card title="Recently viewed" className="lg:col-span-1" bodyClassName="p-0">
          <ul>
            {recent.map((r) => (
              <li key={r.id} className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-2 last:border-b-0">
                <ObjectIcon object={r.object} size={22} />
                <Link href={`/${r.slug}/${r.id}`} className="truncate text-[13px] text-brand-700 hover:underline">{r.name}</Link>
                <span className="ml-auto text-[11px] text-slate-400">{r.label}</span>
              </li>
            ))}
            {recent.length === 0 && <li className="px-4 py-6 text-center text-xs text-slate-500">Records you open show up here.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
