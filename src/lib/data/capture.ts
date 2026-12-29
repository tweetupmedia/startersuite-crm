import "server-only";
import { sql } from "drizzle-orm";
import { db, withTenant, type Tx } from "@/db/client";
import { OBJECTS } from "../objects";
import type { NormalizedLead } from "../capture";
import { insertRecord } from "./mutations";
import { createActivity } from "./domain";

export type CaptureResult =
  | { ok: true; status: "created" | "updated"; object: "lead" | "contact"; id: string }
  | { ok: false; status: number; error: string; fieldErrors?: Record<string, string> };

/** Resolves the organization lead capture writes into. Internal-first: one org, chosen by env var. */
export async function captureTarget(slug: string) {
  const rows = await db.execute<{ organization_id: string; default_owner: string | null }>(sql`select * from capture_org(${slug})`);
  return rows[0] ?? null;
}

/**
 * Creates a lead from a capture submission, or, when the email already belongs
 * to an open lead or a contact, logs the submission on that record instead.
 */
export async function captureLead(slug: string, lead: NormalizedLead): Promise<CaptureResult> {
  const target = await captureTarget(slug);
  if (!target) return { ok: false, status: 503, error: "Lead capture is not set up: LEAD_CAPTURE_ORG_SLUG does not match an organization." };
  if (!target.default_owner) return { ok: false, status: 503, error: "The capture organization has no users to own new leads." };
  const ctx = { orgId: target.organization_id, userId: target.default_owner };
  return withTenant(ctx, (tx) => recordCapture(tx, lead, ctx.userId));
}

/** The tenant-scoped part of captureLead(), run inside withTenant(). */
export async function recordCapture(tx: Tx, lead: NormalizedLead, userId: string): Promise<CaptureResult> {
  let campaignId: string | null = null;
  if (lead.campaign) {
    const [c] = await tx.execute<{ id: string }>(sql`
      select id from campaigns
       where id::text = ${lead.campaign} or lower(name) = lower(${lead.campaign})
       order by (status = 'active') desc, created_at desc limit 1`);
    campaignId = c?.id ?? null;
  }
  const email = typeof lead.values.email === "string" ? lead.values.email : null;
  const subject = `Form submission${lead.values.source ? ` (${lead.values.source})` : ""}`;
  const body = [lead.note, campaignId ? null : lead.campaign ? `Campaign: ${lead.campaign} (not found)` : null].filter(Boolean).join("\n") || null;

  if (email) {
    const [existing] = await tx.execute<{ kind: "lead" | "contact"; id: string }>(sql`
      select 'lead' as kind, id from leads where email = ${email}::citext and status <> 'converted'
      union all
      select 'contact', id from contacts where email = ${email}::citext
      limit 1`);
    if (existing) {
      if (campaignId) {
        const col = sql.raw(existing.kind === "lead" ? "lead_id" : "contact_id");
        // Submitting the form is a response. Later stages and opt-outs are kept.
        await tx.execute(sql`
          insert into campaign_members (organization_id, campaign_id, ${col}, status)
          values (app_current_org(), ${campaignId}::uuid, ${existing.id}::uuid, 'replied')
          on conflict (organization_id, campaign_id, ${col}) where ${col} is not null do update set status = 'replied'
            where campaign_members.status in ('targeted', 'sent', 'opened', 'bounced')`);
        if (existing.kind === "lead") {
          await tx.execute(sql`update leads set campaign_id = coalesce(campaign_id, ${campaignId}::uuid) where id = ${existing.id}::uuid`);
        }
      }
      await createActivity(tx, OBJECTS[existing.kind], existing.id, { type: "note", subject, body }, userId);
      return { ok: true, status: "updated", object: existing.kind, id: existing.id } as const;
    }
  }

  const r = await insertRecord(tx, OBJECTS.lead, { ...lead.values, status: "new", campaignId }, userId);
  if (r.errors) return { ok: false, status: 422, error: "Some fields are invalid.", fieldErrors: r.errors } as const;
  if (lead.note) await createActivity(tx, OBJECTS.lead, r.id!, { type: "note", subject, body }, userId);
  return { ok: true, status: "created", object: "lead", id: r.id! } as const;
}
