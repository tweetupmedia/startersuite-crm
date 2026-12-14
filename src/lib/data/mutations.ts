import "server-only";
import { sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import type { CrmObject } from "@/db/schema";
import { OBJECTS, type FieldDef, type ObjectDef } from "../objects";
import { coerceValue, ValidationError, type FieldValue } from "./coerce";
import { getFields } from "./records";

const IDENT = /^[a-z_][a-z0-9_]*$/;

function editable(fields: FieldDef[]) {
  return fields.filter((f) => !f.readOnly && f.col !== "__name");
}

/** Validates input against the object's fields. Unknown keys are ignored. */
export function validateInput(fields: FieldDef[], input: Record<string, unknown>, { partial }: { partial: boolean }) {
  const values: { field: FieldDef; value: FieldValue }[] = [];
  const errors: Record<string, string> = {};
  for (const field of editable(fields)) {
    if (partial && !(field.key in input)) continue;
    try {
      values.push({ field, value: coerceValue(field, input[field.key]) });
    } catch (e) {
      if (e instanceof ValidationError) errors[field.key] = e.message;
      else throw e;
    }
  }
  return { values, errors };
}

export async function insertRecord(
  tx: Tx, obj: ObjectDef, input: Record<string, unknown>, userId: string,
): Promise<{ id?: string; errors?: Record<string, string> }> {
  const fields = await getFields(tx, obj);
  const { values, errors } = validateInput(fields, input, { partial: false });
  if (Object.keys(errors).length) return { errors };

  const cols: SQL[] = [sql.raw("organization_id")];
  const vals: SQL[] = [sql`app_current_org()`];
  const custom: Record<string, FieldValue> = {};
  for (const { field, value } of values) {
    if (field.custom) {
      if (value !== null) custom[field.col] = value;
      continue;
    }
    if (!IDENT.test(field.col)) throw new Error(`bad column ${field.col}`);
    if (value === null) continue;
    cols.push(sql.raw(field.col));
    vals.push(sql`${value}`);
  }
  const hasOwner = obj.fields.some((f) => f.key === "ownerId");
  if (hasOwner && !values.some((v) => v.field.key === "ownerId" && v.value)) {
    cols.push(sql.raw("owner_id"));
    vals.push(sql`${userId}::uuid`);
  }
  if (hasOwner) {
    cols.push(sql.raw("created_by"));
    vals.push(sql`${userId}::uuid`);
  }
  if (Object.keys(custom).length) {
    cols.push(sql.raw("custom_fields"));
    vals.push(sql`${JSON.stringify(custom)}::jsonb`);
  }
  const rows = await tx.execute<{ id: string }>(sql`
    insert into ${sql.raw(obj.table)} (${sql.join(cols, sql`, `)}) values (${sql.join(vals, sql`, `)}) returning id`);
  return { id: rows[0].id };
}

export async function updateRecord(
  tx: Tx, obj: ObjectDef, id: string, input: Record<string, unknown>,
): Promise<{ errors?: Record<string, string> }> {
  const fields = await getFields(tx, obj);
  const { values, errors } = validateInput(fields, input, { partial: true });
  if (Object.keys(errors).length) return { errors };
  if (!values.length) return {};

  const sets: SQL[] = [];
  let customExpr: SQL = sql.raw("custom_fields");
  for (const { field, value } of values) {
    if (field.custom) {
      customExpr = value === null
        ? sql`(${customExpr} - ${field.col}::text)`
        : sql`jsonb_set(${customExpr}, array[${field.col}::text], ${JSON.stringify(value)}::jsonb, true)`;
      continue;
    }
    if (!IDENT.test(field.col)) throw new Error(`bad column ${field.col}`);
    sets.push(sql`${sql.raw(field.col)} = ${value}`);
  }
  if (values.some((v) => v.field.custom)) sets.push(sql`custom_fields = ${customExpr}`);
  const res = await tx.execute(sql`update ${sql.raw(obj.table)} set ${sql.join(sets, sql`, `)} where id = ${id}::uuid returning id`);
  if (res.length === 0) return { errors: { _: "Record not found" } };
  return {};
}

export async function deleteRecords(tx: Tx, object: CrmObject, ids: string[]) {
  const obj = OBJECTS[object];
  const clean = ids.filter((i) => /^[0-9a-f-]{36}$/i.test(i));
  if (!clean.length) return 0;
  const res = await tx.execute(sql`delete from ${sql.raw(obj.table)} where id in (${sql.join(clean.map((i) => sql`${i}::uuid`), sql`, `)}) returning id`);
  return res.length;
}

/** Converts a database error into a message fit for the UI. */
export function friendlyDbError(e: unknown): string {
  const err = e as { code?: string; message?: string; constraint_name?: string; cause?: { code?: string; message?: string; constraint_name?: string } };
  const src = err.cause?.code ? err.cause : err;
  switch (src.code) {
    case "23505": return `A record with that value already exists${src.constraint_name ? ` (${src.constraint_name.replace(/_/g, " ")})` : ""}.`;
    case "23503": return "That change references a record that does not exist or cannot be removed while other records point to it.";
    case "23514": return "That value is not allowed by a validation rule.";
    case "22023": return src.message ?? "Invalid value.";
    case "22P02": return "One of the values has the wrong format.";
    default: return src.message ?? "Something went wrong.";
  }
}
