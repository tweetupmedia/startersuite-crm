import "server-only";
import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { rangeBounds, type RangeKey } from "./analytics";

const n = (v: unknown) => (v == null ? 0 : Number(v));
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

export type CampaignRow = {
  id: string; name: string; channel: string | null; status: string;
  members: number; responded: number; responseRate: number | null;
  leads: number; converted: number; opportunities: number; pipeline: number; won: number; wonDeals: number;
  cost: number; costPerLead: number | null; roi: number | null;
};

export type SourceRow = {
  source: string; leads: number; qualified: number; converted: number; wonDeals: number; won: number;
  qualifyRate: number | null; convertRate: number | null; winRate: number | null;
};

/**
 * Marketing attribution. Everything is counted inside the selected range:
 * members by when they were added, leads and opportunities by when they were
 * created, and won revenue by when the deal closed.
 */
export async function getMarketingReport(tx: Tx, range: RangeKey) {
  const bounds = sql`bounds as (select start_date, (end_date + 1)::timestamptz as end_ts, start_date::timestamptz as start_ts
                                  from (select ${rangeBounds(range)}) b(start_date, end_date))`;

  const campaigns = await tx.execute<Record<string, unknown>>(sql`
    with ${bounds},
    m as (select campaign_id, count(*) as members, count(*) filter (where status in ('replied','meeting')) as responded
            from campaign_members, bounds where created_at >= start_ts and created_at < end_ts group by campaign_id),
    l as (select campaign_id, count(*) as leads, count(*) filter (where status = 'converted') as converted
            from leads, bounds where campaign_id is not null and created_at >= start_ts and created_at < end_ts group by campaign_id),
    o as (select campaign_id,
                 count(*) filter (where created_at >= start_ts and created_at < end_ts) as opportunities,
                 coalesce(sum(amount) filter (where created_at >= start_ts and created_at < end_ts and stage not in ('closed_won','closed_lost')), 0) as pipeline,
                 coalesce(sum(amount) filter (where stage = 'closed_won' and closed_at >= start_ts and closed_at < end_ts), 0) as won,
                 count(*) filter (where stage = 'closed_won' and closed_at >= start_ts and closed_at < end_ts) as won_deals
            from opportunities, bounds where campaign_id is not null group by campaign_id)
    select c.id, c.name, c.channel, c.status::text as status, coalesce(c.actual_cost, c.budget, 0) as cost,
           coalesce(m.members, 0) as members, coalesce(m.responded, 0) as responded,
           coalesce(l.leads, 0) as leads, coalesce(l.converted, 0) as converted,
           coalesce(o.opportunities, 0) as opportunities, coalesce(o.pipeline, 0) as pipeline,
           coalesce(o.won, 0) as won, coalesce(o.won_deals, 0) as won_deals
      from campaigns c cross join bounds
      left join m on m.campaign_id = c.id
      left join l on l.campaign_id = c.id
      left join o on o.campaign_id = c.id
     where coalesce(m.members, 0) + coalesce(l.leads, 0) + coalesce(o.opportunities, 0) + coalesce(o.won_deals, 0) > 0
        or (coalesce(c.start_date, c.created_at::date) <= bounds.end_ts::date - 1
            and coalesce(c.end_date, '2999-12-31'::date) >= bounds.start_date)
     order by coalesce(o.won, 0) + coalesce(o.pipeline, 0) desc, coalesce(l.leads, 0) desc, c.name`);

  const byCampaign: CampaignRow[] = campaigns.map((r) => {
    const members = n(r.members), responded = n(r.responded), leads = n(r.leads), cost = n(r.cost), won = n(r.won);
    return {
      id: String(r.id), name: String(r.name), channel: (r.channel as string) ?? null, status: String(r.status),
      members, responded, responseRate: ratio(responded, members),
      leads, converted: n(r.converted), opportunities: n(r.opportunities), pipeline: n(r.pipeline), won, wonDeals: n(r.won_deals),
      cost, costPerLead: cost > 0 ? ratio(cost, leads) : null, roi: cost > 0 ? won / cost : null,
    };
  });

  const sources = await tx.execute<Record<string, unknown>>(sql`
    with ${bounds}
    select coalesce(nullif(l.source, ''), 'Unknown') as source,
           count(*) as leads,
           count(*) filter (where l.status in ('qualified','converted')) as qualified,
           count(*) filter (where l.status = 'converted') as converted,
           count(o.id) filter (where o.stage = 'closed_won') as won_deals,
           coalesce(sum(o.amount) filter (where o.stage = 'closed_won'), 0) as won
      from leads l cross join bounds
      left join opportunities o on o.organization_id = l.organization_id and o.id = l.converted_opportunity_id
     where l.created_at >= bounds.start_ts and l.created_at < bounds.end_ts
     group by 1
     order by won desc, leads desc`);

  const bySource: SourceRow[] = sources.map((r) => {
    const leads = n(r.leads), qualified = n(r.qualified), converted = n(r.converted), wonDeals = n(r.won_deals);
    return {
      source: String(r.source), leads, qualified, converted, wonDeals, won: n(r.won),
      qualifyRate: ratio(qualified, leads), convertRate: ratio(converted, leads), winRate: ratio(wonDeals, converted),
    };
  });

  const monthly = await tx.execute<Record<string, unknown>>(sql`
    with months as (
      select generate_series(date_trunc('month', current_date) - interval '11 months', date_trunc('month', current_date), interval '1 month')::date as m
    )
    select to_char(m, 'Mon YY') as label,
           count(l.id) as leads,
           count(l.id) filter (where l.campaign_id is not null) as from_campaigns,
           count(l.id) filter (where l.status = 'converted') as converted
      from months left join leads l on date_trunc('month', l.created_at)::date = months.m
     group by m order by m`);

  const sum = <K extends keyof CampaignRow>(k: K) => byCampaign.reduce((s, r) => s + (r[k] as number), 0);
  const totalLeads = bySource.reduce((s, r) => s + r.leads, 0);
  const totalConverted = bySource.reduce((s, r) => s + r.converted, 0);
  const spend = sum("cost");
  const campaignLeads = sum("leads");

  return {
    totals: {
      leads: totalLeads,
      converted: totalConverted,
      convertRate: ratio(totalConverted, totalLeads),
      members: sum("members"),
      responseRate: ratio(sum("responded"), sum("members")),
      campaignLeads,
      pipeline: sum("pipeline"),
      won: sum("won"),
      spend,
      costPerLead: spend > 0 ? ratio(spend, campaignLeads) : null,
      roi: spend > 0 ? sum("won") / spend : null,
    },
    byCampaign,
    bySource,
    monthly: monthly.map((r) => ({ label: String(r.label), leads: n(r.leads), fromCampaigns: n(r.from_campaigns), converted: n(r.converted) })),
  };
}
