import "server-only";
import { sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import type { ObjectDef } from "../objects";
import { toIso } from "./records";

// ---------------------------------------------------------------------------
// Activity timeline
// ---------------------------------------------------------------------------
export type TimelineItem = {
  id: string;
  type: "email" | "call" | "event" | "task" | "note";
  subject: string;
  body: string | null;
  status: "open" | "completed" | "cancelled";
  direction: string | null;
  callOutcome: string | null;
  durationMinutes: number | null;
  location: string | null;
  priority: string | null;
  occurredAt: string;
  endsAt: string | null;
  completedAt: string | null;
  ownerName: string | null;
  ownerColor: string | null;
  related: { label: string; href: string }[];
};

/**
 * Activities for a record. Accounts roll up activity logged against their
 * contacts, opportunities and cases, so the account timeline is the full story.
 */
export async function getTimeline(tx: Tx, obj: ObjectDef, id: string): Promise<TimelineItem[]> {
  if (!obj.activityCol) return [];
  let scope: SQL = sql`a.${sql.raw(obj.activityCol)} = ${id}::uuid`;
  if (obj.key === "account") {
    scope = sql`(a.account_id = ${id}::uuid
      or a.contact_id in (select c.id from contacts c where c.account_id = ${id}::uuid)
      or a.opportunity_id in (select o.id from opportunities o where o.account_id = ${id}::uuid)
      or a.case_id in (select k.id from cases k where k.account_id = ${id}::uuid))`;
  }
  const rows = await tx.execute<Record<string, unknown>>(sql`
    select a.*, u.full_name as owner_name, u.avatar_color as owner_color,
           concat_ws(' ', c.first_name, c.last_name) as contact_name,
           o.name as opportunity_name, k.subject as case_subject, ac.name as account_name,
           concat_ws(' ', l.first_name, l.last_name) as lead_name
      from activities a
      left join users u on u.organization_id = a.organization_id and u.id = a.owner_id
      left join contacts c on c.organization_id = a.organization_id and c.id = a.contact_id
      left join opportunities o on o.organization_id = a.organization_id and o.id = a.opportunity_id
      left join cases k on k.organization_id = a.organization_id and k.id = a.case_id
      left join accounts ac on ac.organization_id = a.organization_id and ac.id = a.account_id
      left join leads l on l.organization_id = a.organization_id and l.id = a.lead_id
     where ${scope}
     order by a.occurred_at desc
     limit 200`);

  return rows.map((r) => {
    const related: { label: string; href: string }[] = [];
    const add = (col: string, label: unknown, slug: string) => {
      if (r[col] && r[col] !== id && label) related.push({ label: String(label), href: `/${slug}/${r[col]}` });
    };
    add("contact_id", r.contact_name, "contacts");
    add("opportunity_id", r.opportunity_name, "opportunities");
    add("case_id", r.case_subject, "cases");
    add("lead_id", r.lead_name, "leads");
    if (obj.key !== "account") add("account_id", r.account_name, "accounts");
    const iso = toIso;
    return {
      id: String(r.id),
      type: r.type as TimelineItem["type"],
      subject: String(r.subject),
      body: (r.body as string) ?? null,
      status: r.status as TimelineItem["status"],
      direction: (r.direction as string) ?? null,
      callOutcome: (r.call_outcome as string) ?? null,
      durationMinutes: r.duration_minutes == null ? null : Number(r.duration_minutes),
      location: (r.location as string) ?? null,
      priority: (r.priority as string) ?? null,
      occurredAt: iso(r.occurred_at)!,
      endsAt: iso(r.ends_at),
      completedAt: iso(r.completed_at),
      ownerName: (r.owner_name as string) ?? null,
      ownerColor: (r.owner_color as string) ?? null,
      related,
    };
  });
}

export type NewActivity = {
  type: "email" | "call" | "event" | "task" | "note";
  subject: string;
  body?: string | null;
  status?: "open" | "completed";
  direction?: "inbound" | "outbound" | null;
  callOutcome?: string | null;
  durationMinutes?: number | null;
  location?: string | null;
  priority?: "low" | "normal" | "high" | null;
  occurredAt?: string | null;
  endsAt?: string | null;
};

/**
 * Logs an activity against a record, also linking the parent account (and the
 * contact's account) so it appears on every relevant timeline.
 */
export async function createActivity(tx: Tx, obj: ObjectDef, recordId: string, a: NewActivity, userId: string) {
  if (!obj.activityCol) throw new Error(`${obj.label} has no timeline`);
  const links: Record<string, string | null> = { account_id: null, contact_id: null, lead_id: null, opportunity_id: null, case_id: null };
  links[obj.activityCol] = recordId;
  if (obj.key === "contact" || obj.key === "opportunity" || obj.key === "case") {
    const parent = await tx.execute<{ account_id: string | null }>(
      sql`select account_id from ${sql.raw(obj.table)} where id = ${recordId}::uuid`);
    links.account_id = parent[0]?.account_id ?? null;
  }
  const rows = await tx.execute<{ id: string }>(sql`
    insert into activities (organization_id, type, subject, body, status, direction, call_outcome, duration_minutes,
                            location, priority, occurred_at, ends_at, account_id, contact_id, lead_id, opportunity_id, case_id,
                            owner_id, created_by)
    values (app_current_org(), ${a.type}, ${a.subject}, ${a.body ?? null}, ${a.status ?? "completed"}, ${a.direction ?? null},
            ${a.callOutcome ?? null}, ${a.durationMinutes ?? null}, ${a.location ?? null}, ${a.priority ?? null},
            coalesce(${a.occurredAt ?? null}::timestamptz, now()), ${a.endsAt ?? null}::timestamptz,
            ${links.account_id}::uuid, ${links.contact_id}::uuid, ${links.lead_id}::uuid, ${links.opportunity_id}::uuid, ${links.case_id}::uuid,
            ${userId}::uuid, ${userId}::uuid)
    returning id`);
  return rows[0].id;
}

// ---------------------------------------------------------------------------
// Lead conversion: Lead -> Account + Contact + (optional) Opportunity, atomically.
// ---------------------------------------------------------------------------
/** Contact emails are unique, so a lead whose email is already a contact converts into that contact. */
export async function findContactForLead(tx: Tx, leadId: string) {
  const [c] = await tx.execute<{ id: string; name: string; account_id: string | null; account_name: string | null }>(sql`
    select c.id, concat_ws(' ', c.first_name, c.last_name) as name, a.id as account_id, a.name as account_name
      from leads l
      join contacts c on c.organization_id = l.organization_id and c.email = l.email
      left join accounts a on a.organization_id = c.organization_id and a.id = c.account_id
     where l.id = ${leadId}::uuid`);
  return c ? { id: c.id, name: c.name, accountId: c.account_id, accountName: c.account_name } : null;
}

export async function convertLead(
  tx: Tx,
  leadId: string,
  opts: { existingAccountId?: string | null; createOpportunity: boolean; opportunityName?: string; amount?: number | null; closeDate?: string },
  userId: string,
) {
  const [lead] = await tx.execute<Record<string, string | null>>(sql`select * from leads where id = ${leadId}::uuid for update`);
  if (!lead) throw new Error("Lead not found");
  if (lead.status === "converted") throw new Error("This lead has already been converted.");

  const owner = lead.owner_id ?? userId;
  let accountId = opts.existingAccountId ?? null;
  if (!accountId) {
    const [acc] = await tx.execute<{ id: string }>(sql`
      insert into accounts (organization_id, name, industry, website, phone, annual_revenue, employees, billing_city, billing_country, type, owner_id, created_by)
      values (app_current_org(), ${lead.company}, ${lead.industry}, ${lead.website}, ${lead.phone}, ${lead.annual_revenue}::numeric,
              ${lead.employees}::int, ${lead.city}, ${lead.country}, 'prospect', ${owner}::uuid, ${userId}::uuid)
      returning id`);
    accountId = acc.id;
  }
  const existing = await findContactForLead(tx, leadId);
  const [contact] = existing
    // Fill gaps only: what the team already recorded on the contact wins.
    ? await tx.execute<{ id: string }>(sql`
        update contacts set account_id = coalesce(account_id, ${accountId}::uuid),
               phone = coalesce(phone, ${lead.phone}), title = coalesce(title, ${lead.title}),
               mailing_city = coalesce(mailing_city, ${lead.city}), mailing_country = coalesce(mailing_country, ${lead.country}),
               lifecycle_stage = greatest(lifecycle_stage, ${opts.createOpportunity ? "opportunity" : "sql"}::lifecycle_stage)
         where id = ${existing.id}::uuid returning id`)
    : await tx.execute<{ id: string }>(sql`
    insert into contacts (organization_id, account_id, first_name, last_name, email, phone, title, mailing_city, mailing_country,
                          lifecycle_stage, owner_id, created_by)
    values (app_current_org(), ${accountId}::uuid, ${lead.first_name}, ${lead.last_name}, ${lead.email}, ${lead.phone}, ${lead.title},
            ${lead.city}, ${lead.country}, ${opts.createOpportunity ? "opportunity" : "sql"}, ${owner}::uuid, ${userId}::uuid)
    returning id`);

  let opportunityId: string | null = null;
  if (opts.createOpportunity) {
    const closeDate = opts.closeDate ?? new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const [opp] = await tx.execute<{ id: string }>(sql`
      insert into opportunities (organization_id, account_id, primary_contact_id, name, stage, amount, close_date, lead_source, type, owner_id, created_by,
                                 price_book_id, campaign_id)
      values (app_current_org(), ${accountId}::uuid, ${contact.id}::uuid, ${opts.opportunityName || `${lead.company} - New Business`},
              'discovery', ${opts.amount ?? 0}, ${closeDate}::date, ${lead.source}, 'New Business', ${owner}::uuid, ${userId}::uuid,
              (select id from price_books where is_standard limit 1), ${lead.campaign_id}::uuid)
      returning id`);
    opportunityId = opp.id;
  }

  // Carry the lead's history over to the new records.
  await tx.execute(sql`
    update activities set contact_id = ${contact.id}::uuid, account_id = ${accountId}::uuid,
                          opportunity_id = coalesce(opportunity_id, ${opportunityId}::uuid)
     where lead_id = ${leadId}::uuid`);
  await tx.execute(sql`
    update leads set status = 'converted', converted_at = now(), converted_account_id = ${accountId}::uuid,
                     converted_contact_id = ${contact.id}::uuid, converted_opportunity_id = ${opportunityId}::uuid
     where id = ${leadId}::uuid`);
  return { accountId, contactId: contact.id, opportunityId };
}

// ---------------------------------------------------------------------------
// Products, price books and opportunity line items
// ---------------------------------------------------------------------------
export async function getLineItems(tx: Tx, opportunityId: string) {
  const rows = await tx.execute<Record<string, unknown>>(sql`
    select li.id, li.product_id, p.name as product_name, p.sku, p.family, li.quantity, li.unit_price, li.discount_pct, li.total_price,
           pbe.unit_price as list_price
      from opportunity_line_items li
      join products p on p.organization_id = li.organization_id and p.id = li.product_id
      left join price_book_entries pbe on pbe.organization_id = li.organization_id and pbe.id = li.price_book_entry_id
     where li.opportunity_id = ${opportunityId}::uuid
     order by li.created_at`);
  return rows.map((r) => ({
    id: String(r.id), productId: String(r.product_id), productName: String(r.product_name), sku: (r.sku as string) ?? null,
    family: (r.family as string) ?? null, quantity: Number(r.quantity), unitPrice: Number(r.unit_price),
    listPrice: r.list_price == null ? null : Number(r.list_price), discountPct: Number(r.discount_pct), totalPrice: Number(r.total_price),
  }));
}

/** Active entries of the opportunity's price book (or the standard book). */
export async function getAvailableEntries(tx: Tx, opportunityId: string) {
  const rows = await tx.execute<Record<string, unknown>>(sql`
    select pbe.id, p.id as product_id, p.name, p.sku, p.family, pbe.unit_price, pb.name as price_book_name
      from opportunities o
      join price_books pb on pb.organization_id = o.organization_id
                         and pb.id = coalesce(o.price_book_id, (select id from price_books s where s.is_standard limit 1))
      join price_book_entries pbe on pbe.organization_id = pb.organization_id and pbe.price_book_id = pb.id and pbe.is_active
      join products p on p.organization_id = pbe.organization_id and p.id = pbe.product_id and p.is_active
     where o.id = ${opportunityId}::uuid
     order by p.family, p.name`);
  return rows.map((r) => ({
    entryId: String(r.id), productId: String(r.product_id), name: String(r.name), sku: (r.sku as string) ?? null,
    family: (r.family as string) ?? null, unitPrice: Number(r.unit_price), priceBookName: String(r.price_book_name),
  }));
}

export async function addLineItem(tx: Tx, opportunityId: string, entryId: string, quantity: number, discountPct: number, unitPrice?: number | null) {
  await tx.execute(sql`
    insert into opportunity_line_items (organization_id, opportunity_id, product_id, price_book_entry_id, quantity, unit_price, discount_pct)
    select app_current_org(), ${opportunityId}::uuid, pbe.product_id, pbe.id, ${quantity}, coalesce(${unitPrice ?? null}::numeric, pbe.unit_price), ${discountPct}
      from price_book_entries pbe where pbe.id = ${entryId}::uuid`);
}

export async function removeLineItem(tx: Tx, lineItemId: string) {
  await tx.execute(sql`delete from opportunity_line_items where id = ${lineItemId}::uuid`);
}

export async function getPriceBookEntries(tx: Tx, by: { priceBookId?: string; productId?: string }) {
  const cond = by.priceBookId ? sql`pbe.price_book_id = ${by.priceBookId}::uuid` : sql`pbe.product_id = ${by.productId!}::uuid`;
  const rows = await tx.execute<Record<string, unknown>>(sql`
    select pbe.id, pbe.unit_price, pbe.is_active, p.id as product_id, p.name as product_name, p.sku, p.family,
           pb.id as price_book_id, pb.name as price_book_name, pb.is_standard,
           (select count(*) from opportunity_line_items li where li.price_book_entry_id = pbe.id) as uses
      from price_book_entries pbe
      join products p on p.organization_id = pbe.organization_id and p.id = pbe.product_id
      join price_books pb on pb.organization_id = pbe.organization_id and pb.id = pbe.price_book_id
     where ${cond}
     order by pb.is_standard desc, pb.name, p.family, p.name`);
  return rows.map((r) => ({
    id: String(r.id), unitPrice: Number(r.unit_price), isActive: Boolean(r.is_active),
    productId: String(r.product_id), productName: String(r.product_name), sku: (r.sku as string) ?? null, family: (r.family as string) ?? null,
    priceBookId: String(r.price_book_id), priceBookName: String(r.price_book_name), isStandard: Boolean(r.is_standard), uses: Number(r.uses),
  }));
}

export async function upsertPriceBookEntry(tx: Tx, priceBookId: string, productId: string, unitPrice: number) {
  await tx.execute(sql`
    insert into price_book_entries (organization_id, price_book_id, product_id, unit_price)
    values (app_current_org(), ${priceBookId}::uuid, ${productId}::uuid, ${unitPrice})
    on conflict (organization_id, price_book_id, product_id) do update set unit_price = excluded.unit_price, is_active = true`);
}

export async function listOptions(tx: Tx, table: "products" | "price_books") {
  const rows = await tx.execute<{ id: string; name: string }>(sql`select id, name from ${sql.raw(table)} where is_active order by name`);
  return rows.map((r) => ({ id: r.id, name: r.name }));
}
