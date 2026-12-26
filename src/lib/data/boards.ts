import "server-only";
import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { toIso } from "./records";

export type BoardCard = {
  id: string;
  column: string;
  title: string;
  subtitle: string | null;
  amount: number | null;
  weighted: number | null;
  date: string | null;
  overdue: boolean;
  ownerName: string | null;
  ownerColor: string | null;
  tag: string | null;
};

export type BoardFilters = { ownerId?: string | null; q?: string | null; showClosed?: boolean };

const like = (q: string) => `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

/** Open deals, plus deals closed in the last 30 days (or all closed when asked). */
export async function getPipelineBoard(tx: Tx, f: BoardFilters): Promise<BoardCard[]> {
  const rows = await tx.execute<Record<string, unknown>>(sql`
    select o.id, o.stage::text as col, o.name, a.name as account_name, o.amount, o.probability, o.close_date,
           o.close_date < current_date and o.stage not in ('closed_won','closed_lost') as overdue,
           u.full_name as owner_name, u.avatar_color as owner_color, c.name as campaign_name
      from opportunities o
      join accounts a on a.organization_id = o.organization_id and a.id = o.account_id
      left join users u on u.organization_id = o.organization_id and u.id = o.owner_id
      left join campaigns c on c.organization_id = o.organization_id and c.id = o.campaign_id
     where (o.stage not in ('closed_won','closed_lost') or ${f.showClosed ?? false} or o.closed_at > now() - interval '30 days')
       ${f.ownerId ? sql`and o.owner_id = ${f.ownerId}::uuid` : sql``}
       ${f.q ? sql`and (o.name ilike ${like(f.q)} or a.name ilike ${like(f.q)})` : sql``}
     order by o.close_date, o.amount desc
     limit 1000`);
  return rows.map((r) => ({
    id: String(r.id), column: String(r.col), title: String(r.name), subtitle: (r.account_name as string) ?? null,
    amount: Number(r.amount), weighted: Math.round(Number(r.amount) * Number(r.probability)) / 100,
    date: r.close_date ? String(r.close_date).slice(0, 10) : null, overdue: Boolean(r.overdue),
    ownerName: (r.owner_name as string) ?? null, ownerColor: (r.owner_color as string) ?? null, tag: (r.campaign_name as string) ?? null,
  }));
}

/** Leads being worked. Converted leads leave the board (they live on as deals). */
export async function getLeadBoard(tx: Tx, f: BoardFilters): Promise<BoardCard[]> {
  const rows = await tx.execute<Record<string, unknown>>(sql`
    select l.id, l.status::text as col, concat_ws(' ', l.first_name, l.last_name) as name, l.company, l.title, l.rating::text as rating,
           l.source, l.created_at, u.full_name as owner_name, u.avatar_color as owner_color, c.name as campaign_name,
           l.status = 'new' and l.created_at < now() - interval '2 days' as stale
      from leads l
      left join users u on u.organization_id = l.organization_id and u.id = l.owner_id
      left join campaigns c on c.organization_id = l.organization_id and c.id = l.campaign_id
     where l.status <> 'converted'
       and (l.status <> 'unqualified' or ${f.showClosed ?? false} or l.updated_at > now() - interval '30 days')
       ${f.ownerId ? sql`and l.owner_id = ${f.ownerId}::uuid` : sql``}
       ${f.q ? sql`and (concat_ws(' ', l.first_name, l.last_name) ilike ${like(f.q)} or l.company ilike ${like(f.q)} or l.email ilike ${like(f.q)})` : sql``}
     order by l.created_at desc
     limit 1000`);
  return rows.map((r) => ({
    id: String(r.id), column: String(r.col), title: String(r.name), subtitle: [r.title, r.company].filter(Boolean).join(" · ") || null,
    amount: null, weighted: null, date: toIso(r.created_at),
    overdue: Boolean(r.stale), ownerName: (r.owner_name as string) ?? null, ownerColor: (r.owner_color as string) ?? null,
    tag: (r.campaign_name as string) ?? (r.source as string) ?? null,
  }));
}
