import "server-only";
import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { toIso } from "./records";

import { RANGES, type RangeKey } from "./ranges";

export { RANGES, type RangeKey };

export function rangeBounds(range: RangeKey) {
  switch (range) {
    case "this_quarter": return sql`date_trunc('quarter', current_date)::date, (date_trunc('quarter', current_date) + interval '3 months - 1 day')::date`;
    case "this_year": return sql`date_trunc('year', current_date)::date, (date_trunc('year', current_date) + interval '1 year - 1 day')::date`;
    case "last_12m": return sql`(date_trunc('month', current_date) - interval '11 months')::date, (date_trunc('month', current_date) + interval '1 month - 1 day')::date`;
    case "all": return sql`'1900-01-01'::date, '2999-12-31'::date`;
  }
}

const n = (v: unknown) => (v == null ? 0 : Number(v));

type GroupedRow = { revenue: number; isSubtotal: boolean; isGrandTotal: boolean };

/**
 * ROLLUP output arrives as detail rows, a subtotal per group and one grand total.
 * Order groups by subtotal (largest first), each group's subtotal row right after its details.
 */
function orderGroups<T extends GroupedRow>(rows: T[], groupOf: (r: T) => string | null): T[] {
  const grand = rows.filter((r) => r.isGrandTotal);
  const groups = new Map<string, { details: T[]; subtotal?: T }>();
  for (const r of rows) {
    if (r.isGrandTotal) continue;
    const g = groupOf(r) ?? "";
    const entry = groups.get(g) ?? { details: [] };
    if (r.isSubtotal) entry.subtotal = r;
    else entry.details.push(r);
    groups.set(g, entry);
  }
  return [...groups.values()]
    .sort((a, b) => (b.subtotal?.revenue ?? 0) - (a.subtotal?.revenue ?? 0))
    .flatMap((g) => [...g.details.sort((a, b) => b.revenue - a.revenue), ...(g.subtotal ? [g.subtotal] : [])])
    .concat(grand);
}

export async function getAnalytics(tx: Tx, range: RangeKey, ownerId?: string | null) {
  const ownerCond = ownerId ? sql`and f.owner_id = ${ownerId}::uuid` : sql``;
  const bounds = sql`with bounds as (select * from (select ${rangeBounds(range)}) b(start_date, end_date))`;

  // KPIs over opportunities closing in the selected range.
  const [kpi] = await tx.execute<Record<string, unknown>>(sql`
    ${bounds}
    select
      coalesce(sum(f.amount) filter (where f.is_won), 0)                                  as won_amount,
      count(*) filter (where f.is_won)                                                     as won_count,
      count(*) filter (where f.stage = 'closed_lost')                                      as lost_count,
      coalesce(sum(f.amount) filter (where not f.is_closed), 0)                           as open_amount,
      coalesce(sum(f.weighted_amount) filter (where not f.is_closed), 0)                  as weighted_amount,
      count(*) filter (where not f.is_closed)                                              as open_count,
      coalesce(avg(f.amount) filter (where f.is_won), 0)                                  as avg_won,
      coalesce(avg(f.closed_at::date - f.created_at::date) filter (where f.is_won), 0)    as avg_cycle_days
    from opportunity_facts f, bounds
    where f.close_date between bounds.start_date and bounds.end_date ${ownerCond}`);

  // Monthly revenue trend: won vs open pipeline by close month, last 12 months + next 3.
  const monthly = await tx.execute<Record<string, unknown>>(sql`
    with months as (
      select generate_series(date_trunc('month', current_date) - interval '11 months',
                             date_trunc('month', current_date) + interval '3 months', interval '1 month')::date as m
    )
    select to_char(m, 'Mon YY') as label, m as month,
           coalesce(sum(f.amount) filter (where f.is_won), 0) as won,
           coalesce(sum(f.amount) filter (where not f.is_closed), 0) as pipeline,
           coalesce(sum(f.weighted_amount) filter (where not f.is_closed), 0) as weighted
      from months
      left join opportunity_facts f on date_trunc('month', f.close_date) = months.m ${ownerCond}
     group by m order by m`);

  // Open pipeline by stage (funnel).
  const byStage = await tx.execute<Record<string, unknown>>(sql`
    ${bounds}
    select f.stage::text as stage, count(*) as deals, sum(f.amount) as amount, sum(f.weighted_amount) as weighted
      from opportunity_facts f, bounds
     where not f.is_closed and f.close_date between bounds.start_date and bounds.end_date ${ownerCond}
     group by f.stage order by min(array_position(enum_range(null::opportunity_stage), f.stage))`);

  // Forecast by close month and forecast category (open + closed won).
  const forecast = await tx.execute<Record<string, unknown>>(sql`
    with months as (
      select generate_series(date_trunc('month', current_date), date_trunc('month', current_date) + interval '5 months', interval '1 month')::date as m
    )
    select to_char(m, 'Mon YY') as label,
           coalesce(sum(f.amount) filter (where f.forecast_category = 'closed'), 0)    as closed,
           coalesce(sum(f.amount) filter (where f.forecast_category = 'commit'), 0)    as commit,
           coalesce(sum(f.amount) filter (where f.forecast_category = 'best_case'), 0) as best_case,
           coalesce(sum(f.amount) filter (where f.forecast_category = 'pipeline'), 0)  as pipeline
      from months
      left join opportunity_facts f on date_trunc('month', f.close_date) = months.m ${ownerCond}
     group by m order by m`);

  // Top accounts by won revenue, with industry subtotals and a grand total (ROLLUP).
  const topAccounts = await tx.execute<Record<string, unknown>>(sql`
    ${bounds},
    ranked as (
      select f.account_id, f.account_name, coalesce(f.account_industry, 'Unspecified') as industry,
             sum(f.amount) as revenue, count(*) as deals
        from opportunity_facts f, bounds
       where f.is_won and f.close_date between bounds.start_date and bounds.end_date ${ownerCond}
       group by 1, 2, 3
       order by revenue desc
       limit 15
    )
    select industry, account_id, account_name, sum(revenue) as revenue, sum(deals) as deals,
           grouping(industry) as is_grand_total, grouping(account_id) as is_subtotal
      from ranked
     group by rollup (industry, (account_id, account_name))
     order by grouping(industry), industry, grouping(account_id) desc, sum(revenue) desc`);

  // Revenue by product family and product: Price Book Entry -> Line Item -> Opportunity rollup.
  const byProduct = await tx.execute<Record<string, unknown>>(sql`
    ${bounds}
    select coalesce(p.family, 'Other') as family, p.name as product,
           sum(li.quantity) as units, sum(li.total_price) as revenue,
           grouping(p.name) as is_subtotal, grouping(coalesce(p.family, 'Other')) as is_grand_total
      from opportunity_line_items li
      join opportunity_facts f on f.organization_id = li.organization_id and f.opportunity_id = li.opportunity_id
      join products p on p.organization_id = li.organization_id and p.id = li.product_id, bounds
     where f.is_won and f.close_date between bounds.start_date and bounds.end_date ${ownerCond}
     group by rollup (coalesce(p.family, 'Other'), p.name)
     order by grouping(coalesce(p.family, 'Other')), coalesce(p.family, 'Other'), grouping(p.name) desc, sum(li.total_price) desc`);

  // Sales performance by owner.
  const performance = await tx.execute<Record<string, unknown>>(sql`
    ${bounds}
    select u.id, u.full_name as name, u.avatar_color as color,
           coalesce(sum(f.amount) filter (where f.is_won), 0) as won_amount,
           count(f.opportunity_id) filter (where f.is_won) as won_count,
           count(f.opportunity_id) filter (where f.stage = 'closed_lost') as lost_count,
           coalesce(sum(f.amount) filter (where not f.is_closed), 0) as open_amount,
           (select count(*) from activities a where a.owner_id = u.id and a.status = 'completed'
               and a.occurred_at::date between bounds.start_date and bounds.end_date) as activities
      from users u
      cross join bounds
      left join opportunity_facts f on f.owner_id = u.id and f.close_date between bounds.start_date and bounds.end_date
     ${ownerId ? sql`where u.id = ${ownerId}::uuid` : sql``}
     group by u.id, u.full_name, u.avatar_color, bounds.start_date, bounds.end_date
     order by won_amount desc`);

  const won = n(kpi.won_count);
  const lost = n(kpi.lost_count);
  return {
    kpis: {
      wonAmount: n(kpi.won_amount),
      wonCount: won,
      openAmount: n(kpi.open_amount),
      weightedAmount: n(kpi.weighted_amount),
      openCount: n(kpi.open_count),
      winRate: won + lost ? won / (won + lost) : 0,
      avgDeal: n(kpi.avg_won),
      avgCycleDays: Math.round(n(kpi.avg_cycle_days)),
    },
    monthly: monthly.map((m) => ({ label: String(m.label), won: n(m.won), pipeline: n(m.pipeline), weighted: n(m.weighted) })),
    byStage: byStage.map((s) => ({ stage: String(s.stage), deals: n(s.deals), amount: n(s.amount), weighted: n(s.weighted) })),
    forecast: forecast.map((f) => ({ label: String(f.label), closed: n(f.closed), commit: n(f.commit), bestCase: n(f.best_case), pipeline: n(f.pipeline) })),
    topAccounts: orderGroups(topAccounts.map((a) => ({
      industry: a.industry as string | null, accountId: a.account_id as string | null, accountName: a.account_name as string | null,
      revenue: n(a.revenue), deals: n(a.deals), isSubtotal: n(a.is_subtotal) === 1, isGrandTotal: n(a.is_grand_total) === 1,
    })), (r) => r.industry),
    byProduct: orderGroups(byProduct.map((p) => ({
      family: p.family as string | null, product: p.product as string | null, units: n(p.units), revenue: n(p.revenue),
      isSubtotal: n(p.is_subtotal) === 1, isGrandTotal: n(p.is_grand_total) === 1,
    })), (r) => r.family),
    performance: performance.map((p) => {
      const w = n(p.won_count), l = n(p.lost_count);
      return {
        id: String(p.id), name: String(p.name), color: String(p.color), wonAmount: n(p.won_amount), wonCount: w, lostCount: l,
        winRate: w + l ? w / (w + l) : 0, openAmount: n(p.open_amount), activities: n(p.activities),
      };
    }),
  };
}

export type Analytics = Awaited<ReturnType<typeof getAnalytics>>;

/** Home page summary for the signed-in user. */
export async function getHomeSummary(tx: Tx, userId: string) {
  const tasks = await tx.execute<Record<string, unknown>>(sql`
    select a.id, a.subject, a.occurred_at, a.priority, a.type,
           coalesce(o.name, concat_ws(' ', c.first_name, c.last_name), ac.name, concat_ws(' ', l.first_name, l.last_name), k.subject) as related_name,
           case when a.opportunity_id is not null then '/opportunities/' || a.opportunity_id
                when a.contact_id is not null then '/contacts/' || a.contact_id
                when a.account_id is not null then '/accounts/' || a.account_id
                when a.lead_id is not null then '/leads/' || a.lead_id
                else '/cases/' || a.case_id end as href
      from activities a
      left join opportunities o on o.id = a.opportunity_id
      left join contacts c on c.id = a.contact_id
      left join accounts ac on ac.id = a.account_id
      left join leads l on l.id = a.lead_id
      left join cases k on k.id = a.case_id
     where a.owner_id = ${userId}::uuid and a.status = 'open' and a.type in ('task', 'event')
     order by a.occurred_at limit 8`);
  const [mine] = await tx.execute<Record<string, unknown>>(sql`
    select coalesce(sum(amount) filter (where stage not in ('closed_won','closed_lost')), 0) as open_amount,
           count(*) filter (where stage not in ('closed_won','closed_lost')) as open_count,
           coalesce(sum(amount) filter (where stage = 'closed_won' and date_trunc('quarter', close_date) = date_trunc('quarter', current_date)), 0) as won_qtd,
           count(*) filter (where stage not in ('closed_won','closed_lost') and close_date < current_date) as overdue
      from opportunities where owner_id = ${userId}::uuid`);
  const [leadsNew] = await tx.execute<{ n: string }>(sql`select count(*) as n from leads where owner_id = ${userId}::uuid and status in ('new','working')`);
  const [casesOpen] = await tx.execute<{ n: string }>(sql`select count(*) as n from cases where status not in ('resolved','closed')`);
  const [campaignsLive] = await tx.execute<{ n: string; replies: string }>(sql`
    select (select count(*) from campaigns where status = 'active') as n,
           (select count(*) from campaign_members where status in ('replied','meeting') and responded_at > now() - interval '7 days') as replies`);
  const closing = await tx.execute<Record<string, unknown>>(sql`
    select o.id, o.name, o.amount, o.close_date, o.stage::text as stage, a.name as account_name
      from opportunities o join accounts a on a.id = o.account_id
     where o.owner_id = ${userId}::uuid and o.stage not in ('closed_won','closed_lost')
     order by o.close_date limit 6`);
  const recent = await tx.execute<Record<string, unknown>>(sql`
    select rv.object_type::text as object_type, rv.record_id, rv.viewed_at from recently_viewed rv
     where rv.user_id = ${userId}::uuid order by rv.viewed_at desc limit 8`);
  return {
    tasks: tasks.map((t) => ({
      id: String(t.id), subject: String(t.subject), due: toIso(t.occurred_at)!, priority: t.priority as string | null,
      type: String(t.type), relatedName: t.related_name as string | null, href: String(t.href),
    })),
    openAmount: n(mine.open_amount), openCount: n(mine.open_count), wonQtd: n(mine.won_qtd), overdue: n(mine.overdue),
    leadsToWork: n(leadsNew.n), openCases: n(casesOpen.n),
    activeCampaigns: n(campaignsLive.n), repliesThisWeek: n(campaignsLive.replies),
    closing: closing.map((c) => ({
      id: String(c.id), name: String(c.name), amount: n(c.amount), stage: String(c.stage), accountName: String(c.account_name),
      closeDate: String(c.close_date).slice(0, 10),
    })),
    recent: recent.map((r) => ({ objectType: String(r.object_type), recordId: String(r.record_id) })),
  };
}
