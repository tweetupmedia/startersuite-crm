"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { authDirectory, withTenant, type Tx } from "@/db/client";
import type { CrmObject, ViewFilter, ViewSort } from "@/db/schema";
import { getSession, encodeSession, SESSION_COOKIE, type Session } from "@/lib/session";
import { OBJECTS } from "@/lib/objects";
import { insertRecord, updateRecord, deleteRecords, friendlyDbError } from "@/lib/data/mutations";
import { getFields, lookupRecords } from "@/lib/data/records";
import { addLineItem, convertLead, findContactForLead, createActivity, removeLineItem, upsertPriceBookEntry, type NewActivity } from "@/lib/data/domain";
import { MAX_BATCH_ROWS } from "@/lib/import/batches";
import { compileSearch, compileWhere } from "@/lib/query/compile";
import { addCampaignMembers, removeMembers, setMemberStatus, MEMBER_STATUS_VALUES, type MemberStatus } from "@/lib/data/campaigns";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; fieldErrors?: Record<string, string> };

const OBJECT_KEYS = Object.keys(OBJECTS) as CrmObject[];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function objectOf(key: string) {
  if (!OBJECT_KEYS.includes(key as CrmObject)) throw new Error(`Unknown object ${key}`);
  return OBJECTS[key as CrmObject];
}

async function run<T extends object>(fn: (tx: Tx, s: Session) => Promise<Result<T>>): Promise<Result<T>> {
  const s = await getSession();
  try {
    return await withTenant(s, (tx) => fn(tx, s));
  } catch (e) {
    return { ok: false, error: friendlyDbError(e) };
  }
}

// ---------------------------------------------------------------------------
// Session & navigation
// ---------------------------------------------------------------------------
export async function switchUserAction(userId: string) {
  const dir = await authDirectory();
  if (!dir.some((d) => d.user_id === userId)) return;
  (await cookies()).set(SESSION_COOKIE, encodeSession(userId), { httpOnly: true, sameSite: "lax", path: "/" });
  revalidatePath("/", "layout");
}

export async function setWorkspaceAction(ws: string) {
  (await cookies()).set("ssc_ws", ws, { sameSite: "lax", path: "/" });
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------
export async function createRecordAction(objectKey: string, values: Record<string, unknown>): Promise<Result<{ id: string }>> {
  const obj = objectOf(objectKey);
  const res = await run<{ id: string }>(async (tx, s) => {
    const r = await insertRecord(tx, obj, values, s.userId);
    if (r.errors) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: r.errors };
    return { ok: true, id: r.id! };
  });
  if (res.ok) revalidatePath(`/${obj.slug}`);
  return res;
}

export async function updateRecordAction(objectKey: string, id: string, values: Record<string, unknown>): Promise<Result> {
  const obj = objectOf(objectKey);
  if (!UUID.test(id)) return { ok: false, error: "Invalid record" };
  const res = await run<object>(async (tx) => {
    const r = await updateRecord(tx, obj, id, values);
    if (r.errors) return { ok: false, error: Object.values(r.errors)[0] ?? "Invalid value", fieldErrors: r.errors };
    return { ok: true };
  });
  if (res.ok) revalidatePath(`/${obj.slug}/${id}`);
  return res;
}

export async function bulkUpdateAction(objectKey: string, ids: string[], values: Record<string, unknown>): Promise<Result<{ count: number }>> {
  const obj = objectOf(objectKey);
  const res = await run<{ count: number }>(async (tx) => {
    for (const id of ids.filter((i) => UUID.test(i))) {
      const r = await updateRecord(tx, obj, id, values);
      if (r.errors) throw Object.assign(new Error(Object.values(r.errors)[0]), { code: "22023" });
    }
    return { ok: true, count: ids.length };
  });
  revalidatePath(`/${obj.slug}`);
  return res;
}

export async function deleteRecordsAction(objectKey: string, ids: string[]): Promise<Result<{ count: number }>> {
  const obj = objectOf(objectKey);
  const res = await run<{ count: number }>(async (tx) => ({ ok: true, count: await deleteRecords(tx, obj.key, ids) }));
  revalidatePath(`/${obj.slug}`);
  return res;
}

/**
 * CSV import, one batch per call (see splitBatches): each row is inserted in its own
 * savepoint so one bad row doesn't sink the batch. `offset` is how many rows came before.
 */
export async function importCsvAction(
  objectKey: string, rows: Record<string, string>[], offset = 0,
): Promise<Result<{ created: number; failed: { row: number; message: string }[] }>> {
  const obj = objectOf(objectKey);
  if (rows.length > MAX_BATCH_ROWS) return { ok: false, error: `Import up to ${MAX_BATCH_ROWS} rows per batch.` };
  const res = await run<{ created: number; failed: { row: number; message: string }[] }>(async (tx, s) => {
    let created = 0;
    const failed: { row: number; message: string }[] = [];
    for (const [i, row] of rows.entries()) {
      try {
        await tx.transaction(async (sp) => {
          const r = await insertRecord(sp, obj, row, s.userId);
          if (r.errors) throw Object.assign(new Error(Object.values(r.errors).join("; ")), { code: "22023" });
        });
        created++;
      } catch (e) {
        failed.push({ row: offset + i + 2, message: friendlyDbError(e) }); // +2: header row and 1-based numbering
      }
    }
    return { ok: true, created, failed };
  });
  revalidatePath(`/${obj.slug}`);
  return res;
}

export async function lookupAction(objectKey: string, q: string) {
  const obj = objectOf(objectKey);
  const s = await getSession();
  return withTenant(s, (tx) => lookupRecords(tx, obj.key, q));
}

// ---------------------------------------------------------------------------
// List views
// ---------------------------------------------------------------------------
export async function saveViewAction(input: {
  id?: string; objectKey: string; name: string; visibility: "personal" | "shared";
  filters: ViewFilter[]; logic: "and" | "or"; columns: string[]; sort: ViewSort; pinned: boolean;
}): Promise<Result<{ id: string }>> {
  const obj = objectOf(input.objectKey);
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Give the view a name." };
  const res = await run<{ id: string }>(async (tx, s) => {
    // Validate filters compile against this object's fields before saving.
    compileWhere(obj, await getFields(tx, obj), input.filters, input.logic, { userId: s.userId });
    const owner = input.visibility === "personal" ? s.userId : null;
    const filters = JSON.stringify(input.filters), columns = JSON.stringify(input.columns), sort = JSON.stringify(input.sort ?? {});
    if (input.id) {
      const r = await tx.execute<{ id: string }>(sql`
        update list_views set name = ${name}, visibility = ${input.visibility}, owner_id = ${owner}::uuid, filters = ${filters}::jsonb,
               filter_logic = ${input.logic}, columns = ${columns}::jsonb, sort = ${sort}::jsonb, is_pinned = ${input.pinned}
         where id = ${input.id}::uuid returning id`);
      if (!r.length) return { ok: false, error: "View not found." };
      return { ok: true, id: r[0].id };
    }
    const r = await tx.execute<{ id: string }>(sql`
      insert into list_views (organization_id, object_type, name, visibility, owner_id, filters, filter_logic, columns, sort, is_pinned)
      values (app_current_org(), ${obj.key}, ${name}, ${input.visibility}, ${owner}::uuid, ${filters}::jsonb, ${input.logic},
              ${columns}::jsonb, ${sort}::jsonb, ${input.pinned}) returning id`);
    return { ok: true, id: r[0].id };
  });
  revalidatePath(`/${obj.slug}`);
  return res;
}

export async function deleteViewAction(objectKey: string, id: string): Promise<Result> {
  const obj = objectOf(objectKey);
  const res = await run<object>(async (tx) => {
    await tx.execute(sql`delete from list_views where id = ${id}::uuid`);
    return { ok: true };
  });
  revalidatePath(`/${obj.slug}`);
  return res;
}

// ---------------------------------------------------------------------------
// Activities
// ---------------------------------------------------------------------------
export async function logActivityAction(objectKey: string, recordId: string, a: NewActivity): Promise<Result> {
  const obj = objectOf(objectKey);
  if (!a.subject?.trim()) return { ok: false, error: "Add a subject." };
  if (!["email", "call", "event", "task", "note"].includes(a.type)) return { ok: false, error: "Unknown activity type." };
  const res = await run<object>(async (tx, s) => {
    await createActivity(tx, obj, recordId, { ...a, subject: a.subject.trim() }, s.userId);
    return { ok: true };
  });
  revalidatePath(`/${obj.slug}/${recordId}`);
  return res;
}

export async function setActivityStatusAction(path: string, activityId: string, done: boolean): Promise<Result> {
  const res = await run<object>(async (tx) => {
    await tx.execute(sql`update activities set status = ${done ? "completed" : "open"} where id = ${activityId}::uuid`);
    return { ok: true };
  });
  revalidatePath(path.startsWith("/") ? path : "/");
  return res;
}

// ---------------------------------------------------------------------------
// Lead conversion
// ---------------------------------------------------------------------------
/** The contact that already has this lead's email, if any: converting links to it. */
export async function existingContactAction(leadId: string) {
  if (!UUID.test(leadId)) return null;
  const s = await getSession();
  return withTenant(s, (tx) => findContactForLead(tx, leadId));
}

export async function convertLeadAction(leadId: string, opts: {
  existingAccountId?: string | null; createOpportunity: boolean; opportunityName?: string; amount?: number | null; closeDate?: string;
}): Promise<Result<{ accountId: string; contactId: string; opportunityId: string | null }>> {
  const res = await run<{ accountId: string; contactId: string; opportunityId: string | null }>(async (tx, s) => {
    const r = await convertLead(tx, leadId, opts, s.userId);
    return { ok: true, ...r };
  });
  revalidatePath("/leads");
  return res;
}

// ---------------------------------------------------------------------------
// Products on opportunities, price book entries
// ---------------------------------------------------------------------------
export async function addLineItemAction(opportunityId: string, entryId: string, quantity: number, discountPct: number, unitPrice?: number | null): Promise<Result> {
  if (!(quantity > 0)) return { ok: false, error: "Quantity must be greater than 0." };
  if (!(discountPct >= 0 && discountPct <= 100)) return { ok: false, error: "Discount must be between 0 and 100." };
  const res = await run<object>(async (tx) => {
    await addLineItem(tx, opportunityId, entryId, quantity, discountPct, unitPrice);
    return { ok: true };
  });
  revalidatePath(`/opportunities/${opportunityId}`);
  return res;
}

export async function removeLineItemAction(opportunityId: string, lineItemId: string): Promise<Result> {
  const res = await run<object>(async (tx) => {
    await removeLineItem(tx, lineItemId);
    return { ok: true };
  });
  revalidatePath(`/opportunities/${opportunityId}`);
  return res;
}

export async function upsertPriceBookEntryAction(priceBookId: string, productId: string, unitPrice: number, path: string): Promise<Result> {
  if (!(unitPrice >= 0)) return { ok: false, error: "Enter a price of 0 or more." };
  const res = await run<object>(async (tx) => {
    await upsertPriceBookEntry(tx, priceBookId, productId, unitPrice);
    return { ok: true };
  });
  revalidatePath(path);
  return res;
}

// ---------------------------------------------------------------------------
// Custom fields (JSONB metadata engine)
// ---------------------------------------------------------------------------
export async function createCustomFieldAction(input: {
  objectType: string; label: string; key?: string; dataType: string; options: string[]; isRequired: boolean; helpText?: string;
}): Promise<Result> {
  const obj = objectOf(input.objectType);
  const label = input.label.trim();
  if (!label) return { ok: false, error: "Give the field a label." };
  const key = (input.key?.trim() || label).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "f_$1").slice(0, 63);
  if (!/^[a-z][a-z0-9_]*$/.test(key)) return { ok: false, error: "Use letters, numbers and underscores for the API name." };
  if (obj.fields.some((f) => f.col === key)) return { ok: false, error: `"${key}" is already a standard field.` };
  const options = input.options.map((o) => o.trim()).filter(Boolean);
  if (input.dataType === "picklist" && options.length === 0) return { ok: false, error: "Add at least one picklist option." };
  const res = await run<object>(async (tx, s) => {
    if (s.role !== "admin") return { ok: false, error: "Only admins can add custom fields." };
    await tx.execute(sql`
      insert into custom_field_definitions (organization_id, object_type, key, label, data_type, options, is_required, help_text, position)
      values (app_current_org(), ${obj.key}, ${key}, ${label}, ${input.dataType}, ${JSON.stringify(options)}::jsonb, ${input.isRequired},
              ${input.helpText?.trim() || null},
              (select coalesce(max(position), 0) + 1 from custom_field_definitions where object_type = ${obj.key}))`);
    return { ok: true };
  });
  revalidatePath("/settings/fields");
  return res;
}

export async function deleteCustomFieldAction(id: string): Promise<Result> {
  const res = await run<object>(async (tx, s) => {
    if (s.role !== "admin") return { ok: false, error: "Only admins can delete custom fields." };
    const [def] = await tx.execute<{ object_type: CrmObject; key: string }>(
      sql`delete from custom_field_definitions where id = ${id}::uuid returning object_type, key`);
    if (def) {
      // Strip the key from existing records so stored JSONB stays consistent with the definitions.
      await tx.execute(sql`update ${sql.raw(OBJECTS[def.object_type].table)} set custom_fields = custom_fields - ${def.key}::text where custom_fields ? ${def.key}`);
    }
    return { ok: true };
  });
  revalidatePath("/settings/fields");
  return res;
}

// ---------------------------------------------------------------------------
// Campaigns and outreach
// ---------------------------------------------------------------------------
export async function addToCampaignAction(
  objectKey: string, campaignId: string,
  target: { ids: string[] } | { filters: ViewFilter[]; logic: "and" | "or"; q?: string },
): Promise<Result<{ added: number; unsubscribed: number }>> {
  if (objectKey !== "lead" && objectKey !== "contact") return { ok: false, error: "Only leads and contacts can join a campaign." };
  if (!UUID.test(campaignId)) return { ok: false, error: "Pick a campaign." };
  const obj = objectOf(objectKey);
  const res = await run<{ added: number; unsubscribed: number }>(async (tx, s) => {
    let r: { added: number; unsubscribed: number };
    if ("ids" in target) {
      r = await addCampaignMembers(tx, campaignId, objectKey, { ids: target.ids.filter((i) => UUID.test(i)) });
    } else {
      const parts = [sql`true`];
      const where = compileWhere(obj, await getFields(tx, obj), target.filters, target.logic, { userId: s.userId });
      if (where) parts.push(sql`(${where})`);
      const search = target.q ? compileSearch(obj, target.q) : null;
      if (search) parts.push(search);
      r = await addCampaignMembers(tx, campaignId, objectKey, { where: sql.join(parts, sql` and `) });
    }
    return { ok: true, ...r };
  });
  revalidatePath(`/campaigns/${campaignId}`);
  return res;
}

export async function setMemberStatusAction(campaignId: string, memberIds: string[], status: string): Promise<Result<{ count: number }>> {
  if (!MEMBER_STATUS_VALUES.includes(status as MemberStatus)) return { ok: false, error: "Unknown status." };
  const res = await run<{ count: number }>(async (tx) => ({
    ok: true, count: await setMemberStatus(tx, memberIds.filter((i) => UUID.test(i)), status as MemberStatus),
  }));
  revalidatePath(`/campaigns/${campaignId}`);
  return res;
}

export async function removeMembersAction(campaignId: string, memberIds: string[]): Promise<Result<{ count: number }>> {
  const res = await run<{ count: number }>(async (tx) => ({ ok: true, count: await removeMembers(tx, memberIds.filter((i) => UUID.test(i))) }));
  revalidatePath(`/campaigns/${campaignId}`);
  return res;
}

// ---------------------------------------------------------------------------
// Boards
// ---------------------------------------------------------------------------
export async function moveCardAction(objectKey: "opportunity" | "lead", id: string, value: string): Promise<Result> {
  if (objectKey !== "opportunity" && objectKey !== "lead") return { ok: false, error: "Unknown board." };
  const field = objectKey === "opportunity" ? "stage" : "status";
  if (objectKey === "lead" && value === "converted") return { ok: false, error: "Use Convert on the lead to turn it into a deal." };
  const res = await updateRecordAction(objectKey, id, { [field]: value });
  revalidatePath(objectKey === "opportunity" ? "/pipeline" : "/pipeline/leads");
  return res;
}
