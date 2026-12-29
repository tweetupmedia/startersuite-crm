import "server-only";
import { sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { toIso } from "./records";

export type MemberStatus = "targeted" | "sent" | "opened" | "replied" | "meeting" | "unsubscribed" | "bounced";
export const MEMBER_STATUS_VALUES: MemberStatus[] = ["targeted", "sent", "opened", "replied", "meeting", "unsubscribed", "bounced"];

export type CampaignMember = {
  id: string;
  kind: "lead" | "contact";
  recordId: string;
  name: string;
  company: string | null;
  email: string | null;
  status: MemberStatus;
  respondedAt: string | null;
  lastTouchAt: string | null;
  converted: boolean;
};

export type MemberStats = { total: number; byStatus: Record<MemberStatus, number>; responded: number };

export async function listCampaignOptions(tx: Tx) {
  const rows = await tx.execute<{ id: string; name: string; status: string }>(sql`
    select id, name, status from campaigns order by (status = 'active') desc, (status = 'planned') desc, start_date desc nulls last, name`);
  return rows.map((r) => ({ id: r.id, name: r.name, status: r.status }));
}

export async function getCampaignMembers(tx: Tx, campaignId: string, opts: { status?: string; limit?: number } = {}) {
  const statusCond = opts.status && MEMBER_STATUS_VALUES.includes(opts.status as MemberStatus)
    ? sql`and m.status = ${opts.status}::campaign_member_status` : sql``;
  const rows = await tx.execute<Record<string, unknown>>(sql`
    select m.id, m.lead_id, m.contact_id, m.status, m.responded_at, m.last_touch_at,
           case when m.lead_id is not null then concat_ws(' ', l.first_name, l.last_name) else concat_ws(' ', c.first_name, c.last_name) end as name,
           coalesce(l.company, a.name) as company,
           coalesce(l.email, c.email)::text as email,
           (l.status = 'converted') as converted
      from campaign_members m
      left join leads l on l.organization_id = m.organization_id and l.id = m.lead_id
      left join contacts c on c.organization_id = m.organization_id and c.id = m.contact_id
      left join accounts a on a.organization_id = c.organization_id and a.id = c.account_id
     where m.campaign_id = ${campaignId}::uuid ${statusCond}
     order by m.updated_at desc
     limit ${opts.limit ?? 100}`);
  const members: CampaignMember[] = rows.map((r) => ({
    id: String(r.id),
    kind: r.lead_id ? "lead" : "contact",
    recordId: String(r.lead_id ?? r.contact_id),
    name: String(r.name ?? ""),
    company: (r.company as string) ?? null,
    email: (r.email as string) ?? null,
    status: r.status as MemberStatus,
    respondedAt: toIso(r.responded_at),
    lastTouchAt: toIso(r.last_touch_at),
    converted: Boolean(r.converted),
  }));

  const counts = await tx.execute<{ status: MemberStatus; n: string }>(sql`
    select status, count(*) as n from campaign_members where campaign_id = ${campaignId}::uuid group by status`);
  const byStatus = Object.fromEntries(MEMBER_STATUS_VALUES.map((s) => [s, 0])) as Record<MemberStatus, number>;
  for (const c of counts) byStatus[c.status] = Number(c.n);
  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
  return { members, stats: { total, byStatus, responded: byStatus.replied + byStatus.meeting } satisfies MemberStats };
}

/**
 * Adds leads or contacts to a campaign. `source` is either explicit ids or a
 * SQL condition over the object's table (alias `t`) for "everything in this view".
 * Existing members keep their status. Anyone who unsubscribed from an earlier
 * campaign (as this record or another with the same email), or in Apollo, is left out.
 */
export async function addCampaignMembers(
  tx: Tx, campaignId: string, kind: "lead" | "contact", source: { ids: string[] } | { where: SQL },
): Promise<{ added: number; unsubscribed: number }> {
  const table = kind === "lead" ? sql.raw("leads") : sql.raw("contacts");
  const col = kind === "lead" ? sql.raw("lead_id") : sql.raw("contact_id");
  const cond = "ids" in source
    ? (source.ids.length ? sql`t.id in (${sql.join(source.ids.map((i) => sql`${i}::uuid`), sql`, `)})` : sql`false`)
    : source.where;
  const [r] = await tx.execute<{ added: string; unsubscribed: string }>(sql`
    with opted_out as (
      select m.lead_id, m.contact_id, coalesce(l.email, c.email) as email
        from campaign_members m
        left join leads l on l.organization_id = m.organization_id and l.id = m.lead_id
        left join contacts c on c.organization_id = m.organization_id and c.id = m.contact_id
       where m.status = 'unsubscribed'
      union all
      select null, id, email from contacts where custom_fields ->> 'apollo_unsubscribed' = 'Yes'
    ),
    picked as (
      select t.organization_id, c.id as campaign_id, t.id,
             (t.id in (select ${col} from opted_out where ${col} is not null)
              or coalesce(t.email in (select email from opted_out where email is not null), false)) as unsubscribed
        from ${table} t join campaigns c on c.organization_id = t.organization_id and c.id = ${campaignId}::uuid
       where (${cond})
         and not exists (select 1 from campaign_members x where x.campaign_id = c.id and x.${col} = t.id)
    ),
    ins as (
      insert into campaign_members (organization_id, campaign_id, ${col}, status)
      select organization_id, campaign_id, id, 'targeted' from picked where not unsubscribed
      on conflict do nothing
      returning id
    )
    select (select count(*) from ins) as added, (select count(*) from picked where unsubscribed) as unsubscribed`);
  return { added: Number(r.added), unsubscribed: Number(r.unsubscribed) };
}

export async function setMemberStatus(tx: Tx, memberIds: string[], status: MemberStatus) {
  if (!memberIds.length) return 0;
  const rows = await tx.execute(sql`
    update campaign_members set status = ${status}::campaign_member_status
     where id in (${sql.join(memberIds.map((i) => sql`${i}::uuid`), sql`, `)}) returning id`);
  return rows.length;
}

export async function removeMembers(tx: Tx, memberIds: string[]) {
  if (!memberIds.length) return 0;
  const rows = await tx.execute(sql`
    delete from campaign_members where id in (${sql.join(memberIds.map((i) => sql`${i}::uuid`), sql`, `)}) returning id`);
  return rows.length;
}

/** Campaigns a lead or contact belongs to, for its record page. */
export async function getMembershipsFor(tx: Tx, kind: "lead" | "contact", recordId: string) {
  const col = kind === "lead" ? sql.raw("m.lead_id") : sql.raw("m.contact_id");
  const rows = await tx.execute<Record<string, unknown>>(sql`
    select m.id, m.status, m.last_touch_at, c.id as campaign_id, c.name, c.channel
      from campaign_members m join campaigns c on c.organization_id = m.organization_id and c.id = m.campaign_id
     where ${col} = ${recordId}::uuid
     order by m.updated_at desc`);
  return rows.map((r) => ({
    memberId: String(r.id), status: r.status as MemberStatus, lastTouchAt: toIso(r.last_touch_at),
    campaignId: String(r.campaign_id), name: String(r.name), channel: (r.channel as string) ?? null,
  }));
}
