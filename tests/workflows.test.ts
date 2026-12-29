/**
 * Integration tests for the data layer against a migrated + seeded database.
 * Every test runs in a transaction that is rolled back.
 */
import "dotenv/config";
import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { authDirectory, withTenant, type Tx } from "@/db/client";
import { addCampaignMembers } from "@/lib/data/campaigns";
import { recordCapture } from "@/lib/data/capture";
import { convertLead, findContactForLead } from "@/lib/data/domain";
import { normalizeCapture } from "@/lib/capture";

let ctx: { orgId: string; userId: string };

beforeAll(async () => {
  const [u] = await authDirectory();
  ctx = { orgId: u.organization_id, userId: u.user_id };
});

class Rollback extends Error {}
async function scratch(fn: (tx: Tx) => Promise<void>) {
  await withTenant(ctx, async (tx) => { await fn(tx); throw new Rollback(); }).catch((e) => { if (!(e instanceof Rollback)) throw e; });
}
const one = async <T extends Record<string, unknown>>(tx: Tx, q: ReturnType<typeof sql>) => (await tx.execute<T>(q))[0];
const newCampaign = async (tx: Tx, name: string) =>
  (await one<{ id: string }>(tx, sql`insert into campaigns (organization_id, name) values (app_current_org(), ${name}) returning id`)).id;
const newLead = async (tx: Tx, email: string) =>
  (await one<{ id: string }>(tx, sql`insert into leads (organization_id, last_name, company, email, phone, title) values (app_current_org(), 'Probe', 'Probe Ltd', ${email}, '555-0100', 'CEO') returning id`)).id;
const newContact = async (tx: Tx, email: string, accountId: string | null = null) =>
  (await one<{ id: string }>(tx, sql`insert into contacts (organization_id, last_name, email, title, account_id) values (app_current_org(), 'Known', ${email}, 'Founder', ${accountId}::uuid) returning id`)).id;

describe.runIf(process.env.SKIP_DB_TESTS !== "1")("form submissions from known people", () => {
  const submit = (tx: Tx) => recordCapture(tx, normalizeCapture({ email: "probe@known.test", campaign: "Probe campaign" }), ctx.userId);

  for (const kind of ["lead", "contact"] as const) {
    it.each([["sent", "replied"], ["meeting", "meeting"], ["unsubscribed", "unsubscribed"]])(`${kind} member: %s becomes %s`, async (before, after) => {
      await scratch(async (tx) => {
        const campaign = await newCampaign(tx, "Probe campaign");
        const id = await (kind === "lead" ? newLead : newContact)(tx, "probe@known.test");
        await tx.execute(sql`insert into campaign_members (organization_id, campaign_id, ${sql.raw(`${kind}_id`)}, status)
          values (app_current_org(), ${campaign}::uuid, ${id}::uuid, ${before}::campaign_member_status)`);
        expect(await submit(tx)).toMatchObject({ ok: true, status: "updated", object: kind, id });
        const rows = await tx.execute<{ status: string }>(sql`select status from campaign_members where campaign_id = ${campaign}::uuid`);
        expect(rows.map((r) => r.status)).toEqual([after]);
      });
    });
  }
});

describe.runIf(process.env.SKIP_DB_TESTS !== "1")("converting a lead", () => {
  it("links to the contact that already has the email and keeps its details", async () => {
    await scratch(async (tx) => {
      const { id: accountId } = await one<{ id: string }>(tx, sql`insert into accounts (organization_id, name) values (app_current_org(), 'Known Ltd') returning id`);
      const contactId = await newContact(tx, "Probe@Known.test", accountId);
      const leadId = await newLead(tx, "probe@known.test");
      expect(await findContactForLead(tx, leadId)).toMatchObject({ id: contactId, accountId, accountName: "Known Ltd" });
      const r = await convertLead(tx, leadId, { existingAccountId: accountId, createOpportunity: true }, ctx.userId);
      expect(r).toMatchObject({ accountId, contactId });
      const c = await one(tx, sql`select title, phone, lifecycle_stage, account_id from contacts where id = ${contactId}::uuid`);
      expect(c).toMatchObject({ title: "Founder", phone: "555-0100", lifecycle_stage: "opportunity", account_id: accountId });
    });
  });

  it("creates a contact when the email is new", async () => {
    await scratch(async (tx) => {
      const leadId = await newLead(tx, "probe@new.test");
      expect(await findContactForLead(tx, leadId)).toBeNull();
      const r = await convertLead(tx, leadId, { createOpportunity: false }, ctx.userId);
      expect(await one(tx, sql`select email, account_id from contacts where id = ${r.contactId}::uuid`)).toMatchObject({ email: "probe@new.test", account_id: r.accountId });
    });
  });
});

describe.runIf(process.env.SKIP_DB_TESTS !== "1")("closing a deal", () => {
  const openDeal = (tx: Tx) => one<{ id: string }>(tx, sql`
    insert into opportunities (organization_id, account_id, name, stage, close_date)
    select app_current_org(), id, 'Probe deal', 'proposal', current_date + 90 from accounts limit 1 returning id`);
  const dates = sql`close_date = current_date as today, close_date = current_date + 5 as planned`;

  it.each(["closed_won", "closed_lost"])("%s moves the close date to today", async (stage) => {
    await scratch(async (tx) => {
      const { id } = await openDeal(tx);
      expect((await one(tx, sql`update opportunities set stage = ${stage}::opportunity_stage where id = ${id}::uuid returning ${dates}`)).today).toBe(true);
    });
  });

  it("keeps a close date set in the same edit, and later corrections", async () => {
    await scratch(async (tx) => {
      const { id } = await openDeal(tx);
      expect((await one(tx, sql`update opportunities set stage = 'closed_won', close_date = current_date + 5 where id = ${id}::uuid returning ${dates}`)).planned).toBe(true);
      expect((await one(tx, sql`update opportunities set name = 'Renamed' where id = ${id}::uuid returning ${dates}`)).planned).toBe(true);
    });
  });
});

describe.runIf(process.env.SKIP_DB_TESTS !== "1")("adding people to a campaign", () => {
  it("leaves out anyone who unsubscribed, by record or by email", async () => {
    await scratch(async (tx) => {
      const [first, second] = [await newCampaign(tx, "First"), await newCampaign(tx, "Second")];
      const optedOut = await newLead(tx, "out@probe.test");
      const sameEmail = await newLead(tx, "OUT@probe.test");
      const fine = await newLead(tx, "in@probe.test");
      const contact = await newContact(tx, "out@probe.test");
      await tx.execute(sql`insert into campaign_members (organization_id, campaign_id, lead_id, status) values (app_current_org(), ${first}::uuid, ${optedOut}::uuid, 'unsubscribed')`);
      const ids = [optedOut, sameEmail, fine];
      expect(await addCampaignMembers(tx, second, "lead", { ids })).toEqual({ added: 1, unsubscribed: 2 });
      expect(await addCampaignMembers(tx, second, "contact", { ids: [contact] })).toEqual({ added: 0, unsubscribed: 1 });
      expect(await addCampaignMembers(tx, second, "lead", { ids: [fine] })).toEqual({ added: 0, unsubscribed: 0 });
    });
  });
});
