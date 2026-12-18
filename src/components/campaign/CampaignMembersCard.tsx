"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Trash2, UserPlus } from "lucide-react";
import { MEMBER_STATUSES, OBJECTS } from "@/lib/objects";
import { removeMembersAction, setMemberStatusAction } from "@/app/actions";
import { Badge, Button, Card, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtRelative } from "@/lib/format";
import type { CampaignMember, MemberStats } from "@/lib/data/campaigns";

const tone = (s: string) => MEMBER_STATUSES.find((o) => o.value === s)?.tone ?? "gray";
const label = (s: string) => MEMBER_STATUSES.find((o) => o.value === s)?.label ?? s;

/** Outreach tracker: who the campaign reached and where each person is. */
export function CampaignMembersCard({ campaignId, members, stats, status }: {
  campaignId: string; members: CampaignMember[]; stats: MemberStats; status: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const ids = [...selected];

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const r = await fn();
      setNotice(r.ok ? done : r.error ?? "Something went wrong");
      setSelected(new Set());
      router.refresh();
    });

  const responseRate = stats.total ? Math.round((stats.responded / stats.total) * 100) : 0;
  const filterHref = (s: string | null) => (s ? `?members=${s}` : "?");
  const addFrom = (obj: "lead" | "contact") => `/${OBJECTS[obj].slug}?addTo=${campaignId}`;

  return (
    <Card
      bodyClassName="p-0"
      title={<span>Outreach ({stats.total.toLocaleString()} people · {responseRate}% responded)</span>}
      actions={
        <>
          <Link href={addFrom("lead")} className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-brand-700 hover:bg-slate-100"><UserPlus size={13} />Add leads</Link>
          <Link href={addFrom("contact")} className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-brand-700 hover:bg-slate-100"><UserPlus size={13} />Add contacts</Link>
        </>
      }
    >
      {/* Status funnel */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-4 py-2.5">
        <Link href={filterHref(null)} scroll={false} className={cn("rounded-full px-2.5 py-0.5 text-xs", !status ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200")}>
          All {stats.total}
        </Link>
        {MEMBER_STATUSES.map((s) => (
          <Link key={s.value} href={filterHref(s.value)} scroll={false}
            className={cn("rounded-full px-2.5 py-0.5 text-xs", status === s.value ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200")}>
            {s.label} {stats.byStatus[s.value as keyof MemberStats["byStatus"]]}
          </Link>
        ))}
      </div>

      {notice && <p className="border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-xs text-slate-700">{notice}</p>}

      {selected.size > 0 && (
        <div className="flex items-center gap-2 border-b border-brand-200 bg-brand-50 px-4 py-1.5 text-xs">
          <span className="font-medium text-brand-800">{selected.size} selected</span>
          <Select className="h-7 w-40" defaultValue="" disabled={pending} onChange={(e) => {
            const v = e.target.value;
            if (v) act(() => setMemberStatusAction(campaignId, ids, v), `Marked ${ids.length} as ${label(v)}.`);
          }}>
            <option value="">Set status…</option>
            {MEMBER_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => removeMembersAction(campaignId, ids), `Removed ${ids.length}.`)}>
            <Trash2 size={13} />Remove
          </Button>
        </div>
      )}

      {members.length === 0 ? (
        <p className="px-4 py-6 text-center text-xs text-slate-500">
          Nobody here yet. Add leads or contacts from a list view, or import an Apollo list.
        </p>
      ) : (
        <table className={cn("w-full text-[13px]", pending && "opacity-60")}>
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
              <th className="w-8 px-4 py-2">
                <input type="checkbox" aria-label="Select all" checked={selected.size === members.length}
                  onChange={(e) => setSelected(e.target.checked ? new Set(members.map((m) => m.id)) : new Set())} />
              </th>
              <th className="py-2 font-medium">Person</th>
              <th className="py-2 font-medium">Status</th>
              <th className="px-4 py-2 text-right font-medium">Last touch</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id} className="border-b border-slate-50 hover:bg-slate-50">
                <td className="px-4 py-1.5">
                  <input type="checkbox" aria-label={`Select ${m.name}`} checked={selected.has(m.id)} onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(m.id); else next.delete(m.id);
                    setSelected(next);
                  }} />
                </td>
                <td className="py-1.5">
                  <Link href={`/${m.kind === "lead" ? "leads" : "contacts"}/${m.recordId}`} className="font-medium text-brand-700 hover:underline">{m.name || "(no name)"}</Link>
                  <span className="ml-2 text-xs text-slate-500">{[m.company, m.email].filter(Boolean).join(" · ")}</span>
                  {m.converted && <Badge tone="teal" className="ml-2">Converted</Badge>}
                </td>
                <td className="py-1.5">
                  <select aria-label="Outreach status" value={m.status} disabled={pending}
                    onChange={(e) => act(() => setMemberStatusAction(campaignId, [m.id], e.target.value), `${m.name}: ${label(e.target.value)}.`)}
                    className="rounded border-0 bg-transparent py-0 pl-0 pr-6 text-xs focus:ring-1 focus:ring-brand-500">
                    {MEMBER_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </td>
                <td className="px-4 py-1.5 text-right text-xs text-slate-500">{m.lastTouchAt ? fmtRelative(m.lastTouchAt) : "Not yet"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {stats.total > members.length && (
        <p className="border-t border-slate-100 px-4 py-2 text-center text-xs text-slate-500">Showing the {members.length} most recently updated.</p>
      )}
    </Card>
  );
}

export function MembershipsCard({ memberships }: {
  memberships: { memberId: string; status: string; campaignId: string; name: string; channel: string | null; lastTouchAt: string | null }[];
}) {
  return (
    <Card bodyClassName="p-0" title={`Campaigns (${memberships.length})`}>
      {memberships.length === 0 ? (
        <p className="px-4 py-4 text-xs text-slate-500">Not in any campaign yet. Add from the list view with Add to campaign.</p>
      ) : (
        <ul>
          {memberships.map((m) => (
            <li key={m.memberId} className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2 last:border-b-0">
              <span>
                <Link href={`/campaigns/${m.campaignId}`} className="text-[13px] font-medium text-brand-700 hover:underline">{m.name}</Link>
                {m.channel && <span className="ml-2 text-xs text-slate-500">{m.channel}</span>}
              </span>
              <Badge tone={tone(m.status)}>{label(m.status)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
