import "server-only";
import { sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import type { CrmObject, ViewFilter, ViewSort } from "@/db/schema";
import { OBJECTS, allFields, customFieldDefs, type FieldDef, type ObjectDef, type CustomFieldDefRow } from "../objects";
import { compileSearch, compileWhere, fieldExpr, labelExpr } from "../query/compile";

/** Timestamps arrive as Postgres text ("2026-01-02 03:04:05+00") through drizzle; normalize to ISO 8601. */
export function toIso(v: unknown): string | null {
  if (v == null || v === "") return null;
  const d = v instanceof Date ? v : new Date(String(v).replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString();
}

export type Row = Record<string, unknown> & { id: string; name: string };

export async function getCustomFieldDefs(tx: Tx, object: CrmObject): Promise<FieldDef[]> {
  const rows = await tx.execute<{ key: string; label: string; data_type: string; options: string[]; is_required: boolean; help_text: string | null }>(sql`
    select key, label, data_type, options, is_required, help_text
      from custom_field_definitions where object_type = ${object} order by position, label`);
  return customFieldDefs(
    rows.map((r): CustomFieldDefRow => ({ key: r.key, label: r.label, dataType: r.data_type, options: r.options, isRequired: r.is_required, helpText: r.help_text })),
  );
}

export async function getFields(tx: Tx, obj: ObjectDef) {
  return allFields(obj, await getCustomFieldDefs(tx, obj.key));
}

function selectList(obj: ObjectDef, fields: FieldDef[]): SQL {
  const parts: SQL[] = [sql`t.id`, sql`t.organization_id`, sql.raw(`(${obj.nameSql}) as "__name"`)];
  for (const f of fields) {
    if (f.col === "__name" || f.custom) continue;
    parts.push(sql.raw(`t.${f.col} as "${f.key}"`));
    const label = labelExpr(obj, f, OBJECTS);
    if (label) parts.push(sql`${label} as ${sql.identifier(`${f.key}__label`)}`);
  }
  if (fields.some((f) => f.custom)) parts.push(sql`t.custom_fields as "__custom"`);
  return sql.join(parts, sql`, `);
}

/** Normalizes driver values into JSON-safe values keyed by field key. */
export function mapRow(fields: FieldDef[], raw: Record<string, unknown>): Row {
  const custom = (raw.__custom ?? {}) as Record<string, unknown>;
  const out: Row = { id: String(raw.id), name: String(raw.__name ?? "") };
  for (const f of fields) {
    if (f.col === "__name") continue;
    let v = f.custom ? custom[f.col] : raw[f.key];
    if (v != null && f.type === "datetime") v = toIso(v);
    else if (v != null && f.type === "date") v = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
    else if (v != null && (f.type === "number" || f.type === "currency" || f.type === "percent")) v = Number(v);
    out[f.key] = v ?? null;
    const label = raw[`${f.key}__label`];
    if (label !== undefined) out[`${f.key}__label`] = label;
  }
  return out;
}

export type ListQuery = {
  filters: ViewFilter[];
  logic: "and" | "or";
  search?: string;
  sort?: ViewSort;
  page?: number;
  pageSize?: number;
  recentOnly?: boolean;
};

export async function listRecords(tx: Tx, obj: ObjectDef, fields: FieldDef[], q: ListQuery, userId: string) {
  const pageSize = Math.min(Math.max(q.pageSize ?? 25, 1), 200);
  const page = Math.max(q.page ?? 1, 1);
  const conds: SQL[] = [sql`t.organization_id = app_current_org()`];
  const where = compileWhere(obj, fields, q.filters, q.logic, { userId });
  if (where) conds.push(sql`(${where})`);
  const search = q.search ? compileSearch(obj, q.search) : null;
  if (search) conds.push(search);

  const byKey = new Map(fields.map((f) => [f.key, f]));
  const sortField = byKey.get(q.sort?.field ?? "") ?? byKey.get(obj.defaultSort.field)!;
  const dir = (q.sort?.field ? q.sort.dir : obj.defaultSort.dir) === "desc" ? sql.raw("desc") : sql.raw("asc");
  const sortExpr = labelExpr(obj, sortField, OBJECTS) ?? fieldExpr(obj, sortField);

  const recentJoin = q.recentOnly
    ? sql`join recently_viewed rv on rv.organization_id = t.organization_id and rv.record_id = t.id and rv.object_type = ${obj.key} and rv.user_id = app_current_user()`
    : sql``;
  const order = q.recentOnly ? sql`rv.viewed_at desc` : sql`${sortExpr} ${dir} nulls last, t.id`;

  const rows = await tx.execute<Record<string, unknown>>(sql`
    select ${selectList(obj, fields)}, count(*) over () as "__total"
      from ${sql.raw(obj.table)} t ${recentJoin}
     where ${sql.join(conds, sql` and `)}
     order by ${order}
     limit ${pageSize} offset ${(page - 1) * pageSize}`);

  let total = rows.length ? Number(rows[0].__total) : 0;
  if (!rows.length && page > 1) {
    const c = await tx.execute<{ n: string }>(sql`select count(*) as n from ${sql.raw(obj.table)} t ${recentJoin} where ${sql.join(conds, sql` and `)}`);
    total = Number(c[0]?.n ?? 0);
  }
  return { rows: rows.map((r) => mapRow(fields, r)), total, page, pageSize };
}

export async function getRecord(tx: Tx, obj: ObjectDef, fields: FieldDef[], id: string): Promise<Row | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const rows = await tx.execute<Record<string, unknown>>(sql`
    select ${selectList(obj, fields)} from ${sql.raw(obj.table)} t where t.id = ${id}::uuid`);
  return rows[0] ? mapRow(fields, rows[0]) : null;
}

export async function trackRecentlyViewed(tx: Tx, object: CrmObject, recordId: string, userId: string) {
  await tx.execute(sql`
    insert into recently_viewed (organization_id, user_id, object_type, record_id)
    values (app_current_org(), ${userId}::uuid, ${object}, ${recordId}::uuid)
    on conflict (organization_id, user_id, object_type, record_id) do update set viewed_at = now()`);
}

export type RelatedBlock = {
  key: string; title: string; object: CrmObject; slug: string; fkField: string; total: number;
  columns: FieldDef[]; rows: Row[];
};

export async function getRelatedLists(tx: Tx, obj: ObjectDef, recordId: string): Promise<RelatedBlock[]> {
  const out: RelatedBlock[] = [];
  for (const rel of obj.related) {
    const child = OBJECTS[rel.object];
    const fields = allFields(child);
    const res = await listRecords(tx, child, fields, {
      filters: [{ field: rel.fkField, op: "eq", value: recordId }],
      logic: "and",
      sort: { field: "createdAt", dir: "desc" },
      pageSize: 5,
    }, "00000000-0000-0000-0000-000000000000");
    out.push({
      key: rel.key, title: rel.title, object: child.key, slug: child.slug, fkField: rel.fkField, total: res.total,
      columns: rel.columns.map((k) => fields.find((f) => f.key === k)!).filter(Boolean), rows: res.rows,
    });
  }
  return out;
}

export async function listUsers(tx: Tx) {
  const rows = await tx.execute<{ id: string; full_name: string; email: string; avatar_color: string; role: string }>(
    sql`select id, full_name, email, avatar_color, role from users order by full_name`);
  return rows.map((r) => ({ id: r.id, name: r.full_name, email: r.email, color: r.avatar_color, role: r.role }));
}

/** Lightweight lookup used by reference-field pickers. */
export async function lookupRecords(tx: Tx, object: CrmObject, q: string, limit = 8) {
  const obj = OBJECTS[object];
  const search = compileSearch(obj, q);
  const rows = await tx.execute<{ id: string; name: string }>(sql`
    select t.id, ${sql.raw(`(${obj.nameSql})`)} as name from ${sql.raw(obj.table)} t
     ${search ? sql`where ${search}` : sql``}
     order by 2 limit ${limit}`);
  return rows.map((r) => ({ id: r.id, name: r.name }));
}
