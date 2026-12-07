/**
 * Compiles list-view filters, search and sort into parameterized SQL.
 * Column names come only from object metadata (never from the request), and
 * every user-supplied value is bound as a parameter.
 */
import { sql, type SQL } from "drizzle-orm";
import type { FieldDef, ObjectDef } from "../objects";
import { VALUELESS_OPS, type ViewFilter } from "../filters";

const IDENT = /^[a-z_][a-z0-9_]*$/;

export class FilterError extends Error {}

function ident(name: string): SQL {
  if (!IDENT.test(name)) throw new FilterError(`Invalid column ${name}`);
  return sql.raw(`t.${name}`);
}

const isNumeric = (f: FieldDef) => f.type === "number" || f.type === "currency" || f.type === "percent";
const isTextual = (f: FieldDef) => ["text", "textarea", "email", "phone", "url"].includes(f.type);

/** SQL expression for a field's value on alias `t`, typed for comparisons. */
export function fieldExpr(obj: ObjectDef, field: FieldDef): SQL {
  if (field.col === "__name") return sql.raw(`(${obj.nameSql})`);
  if (field.custom) {
    if (!IDENT.test(field.col)) throw new FilterError(`Invalid custom field ${field.col}`);
    const raw = sql`(t.custom_fields ->> ${field.col})`;
    if (isNumeric(field)) return sql`(${raw})::numeric`;
    if (field.type === "date") return sql`(${raw})::date`;
    if (field.type === "boolean") return sql`(${raw})::boolean`;
    return raw;
  }
  return ident(field.col);
}

/** Label expression for reference/user fields (used for display and sorting). */
export function labelExpr(obj: ObjectDef, field: FieldDef, objects: Record<string, ObjectDef>): SQL | null {
  if (field.type === "user") {
    return sql`(select u.full_name from users u where u.organization_id = t.organization_id and u.id = ${fieldExpr(obj, field)})`;
  }
  if (field.type === "reference" && field.reference) {
    const ref = objects[field.reference];
    const nameSql = ref.nameSql.replaceAll("t.", "r.");
    return sql`(select ${sql.raw(nameSql)} from ${sql.raw(ref.table)} r where r.organization_id = t.organization_id and r.id = ${fieldExpr(obj, field)})`;
  }
  return null;
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) throw new FilterError(`Expected a number, got ${String(v)}`);
  return n;
}

function dateStr(v: unknown): string {
  const s = String(v ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new FilterError(`Expected a date (YYYY-MM-DD), got ${s}`);
  return s;
}

function uuid(v: unknown): string {
  const s = String(v ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(s)) throw new FilterError(`Expected a record id, got ${s}`);
  return s;
}

function likeEscape(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export type CompileContext = { userId: string };

export function compileFilter(obj: ObjectDef, field: FieldDef, f: ViewFilter, ctx: CompileContext): SQL {
  const e = fieldExpr(obj, field);
  const v = f.value;
  if (!VALUELESS_OPS.includes(f.op) && (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0))) {
    throw new FilterError(`"${field.label}" needs a value`);
  }

  const isDate = field.type === "date" || field.type === "datetime";
  const typed = (val: unknown): SQL => {
    if (isNumeric(field)) return sql`${num(val)}::numeric`;
    if (field.type === "date") return sql`${dateStr(val)}::date`;
    if (field.type === "datetime") return sql`${dateStr(val)}::date`;
    if (field.type === "boolean") return sql`${val === true || val === "true"}::boolean`;
    if (field.type === "user" || field.type === "reference") return sql`${uuid(val)}::uuid`;
    return sql`${String(val)}`;
  };
  // datetime columns compare by calendar day.
  const cmp = field.type === "datetime" ? sql`(${e})::date` : field.type === "picklist" ? sql`(${e})::text` : e;

  switch (f.op) {
    case "eq":
      if (isTextual(field)) return sql`lower(${e}::text) = lower(${String(v)})`;
      return sql`${cmp} = ${typed(v)}`;
    case "neq":
      if (isTextual(field)) return sql`lower(${e}::text) is distinct from lower(${String(v)})`;
      return sql`${cmp} is distinct from ${typed(v)}`;
    case "contains":
      return sql`${e}::text ilike ${"%" + likeEscape(String(v)) + "%"}`;
    case "not_contains":
      return sql`coalesce(${e}::text, '') not ilike ${"%" + likeEscape(String(v)) + "%"}`;
    case "starts_with":
      return sql`${e}::text ilike ${likeEscape(String(v)) + "%"}`;
    case "gt": return sql`${cmp} > ${typed(v)}`;
    case "gte": return sql`${cmp} >= ${typed(v)}`;
    case "lt": return sql`${cmp} < ${typed(v)}`;
    case "lte": return sql`${cmp} <= ${typed(v)}`;
    case "in": {
      const values = (Array.isArray(v) ? v : String(v).split(",")).map((x) => String(x).trim()).filter(Boolean);
      if (field.options) {
        const allowed = new Set(field.options.map((o) => o.value));
        for (const x of values) if (!allowed.has(x)) throw new FilterError(`"${x}" is not a valid ${field.label}`);
      }
      return sql`(${e})::text in (${sql.join(values.map((x) => sql`${x}`), sql`, `)})`;
    }
    case "is_empty":
      return isTextual(field) ? sql`coalesce(${e}::text, '') = ''` : sql`${e} is null`;
    case "is_not_empty":
      return isTextual(field) ? sql`coalesce(${e}::text, '') <> ''` : sql`${e} is not null`;
    case "is_me":
      return sql`${e} = ${uuid(ctx.userId)}::uuid`;
    case "within_days": {
      const days = Math.max(0, Math.min(3650, Math.trunc(num(v))));
      if (!isDate) throw new FilterError(`"${field.label}" is not a date`);
      return sql`${e} >= (current_date - ${days}::int)`;
    }
    case "this_month":
      return sql`date_trunc('month', ${e}) = date_trunc('month', current_date)`;
    case "this_quarter":
      return sql`date_trunc('quarter', ${e}) = date_trunc('quarter', current_date)`;
    default:
      throw new FilterError(`Unsupported operator ${String(f.op)}`);
  }
}

export function compileWhere(
  obj: ObjectDef,
  fields: FieldDef[],
  filters: ViewFilter[],
  logic: "and" | "or",
  ctx: CompileContext,
): SQL | null {
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const parts: SQL[] = [];
  for (const f of filters) {
    const field = byKey.get(f.field);
    if (!field) throw new FilterError(`Unknown field ${f.field}`);
    parts.push(sql`(${compileFilter(obj, field, f, ctx)})`);
  }
  if (parts.length === 0) return null;
  return sql.join(parts, logic === "or" ? sql` or ` : sql` and `);
}

export function compileSearch(obj: ObjectDef, q: string): SQL | null {
  const term = q.trim();
  if (!term) return null;
  const pattern = "%" + likeEscape(term) + "%";
  const parts = obj.searchCols.map((c) => sql`${ident(c)}::text ilike ${pattern}`);
  parts.push(sql`${sql.raw(`(${obj.nameSql})`)} ilike ${pattern}`);
  return sql`(${sql.join(parts, sql` or `)})`;
}
