/**
 * Filter vocabulary shared by the filter builder UI and the SQL compiler.
 * Client-safe: no database imports.
 */
import type { FilterOperator, ViewFilter } from "@/db/schema";
import type { FieldDef, FieldType } from "./objects";

export type { FilterOperator, ViewFilter };

export const OPERATOR_LABELS: Record<FilterOperator, string> = {
  eq: "equals",
  neq: "does not equal",
  contains: "contains",
  not_contains: "does not contain",
  starts_with: "starts with",
  gt: "greater than",
  gte: "at least",
  lt: "less than",
  lte: "at most",
  in: "is any of",
  is_empty: "is empty",
  is_not_empty: "is not empty",
  is_me: "is me",
  within_days: "in the last N days",
  this_month: "is this month",
  this_quarter: "is this quarter",
};

const TEXT_OPS: FilterOperator[] = ["contains", "eq", "neq", "starts_with", "not_contains", "is_empty", "is_not_empty"];
const NUM_OPS: FilterOperator[] = ["eq", "neq", "gt", "gte", "lt", "lte", "is_empty", "is_not_empty"];
const DATE_OPS: FilterOperator[] = ["within_days", "this_month", "this_quarter", "eq", "gt", "lt", "is_empty", "is_not_empty"];

export function operatorsFor(type: FieldType): FilterOperator[] {
  switch (type) {
    case "text": case "textarea": case "email": case "phone": case "url": return TEXT_OPS;
    case "number": case "currency": case "percent": return NUM_OPS;
    case "date": case "datetime": return DATE_OPS;
    case "boolean": return ["eq"];
    case "picklist": return ["in", "eq", "neq", "is_empty", "is_not_empty"];
    case "user": return ["is_me", "eq", "neq", "is_empty", "is_not_empty"];
    case "reference": return ["eq", "is_empty", "is_not_empty"];
  }
}

export const VALUELESS_OPS: FilterOperator[] = ["is_empty", "is_not_empty", "is_me", "this_month", "this_quarter"];

export function describeFilter(field: FieldDef | undefined, f: ViewFilter): string {
  const label = field?.label ?? f.field;
  const op = OPERATOR_LABELS[f.op] ?? f.op;
  if (VALUELESS_OPS.includes(f.op)) return `${label} ${op}`;
  let value: string;
  if (Array.isArray(f.value)) {
    value = f.value.map((v) => field?.options?.find((o) => o.value === v)?.label ?? v).join(", ");
  } else if (field?.type === "picklist") {
    value = field.options?.find((o) => o.value === f.value)?.label ?? String(f.value);
  } else if (f.op === "within_days") {
    return `${label} in the last ${f.value} days`;
  } else {
    value = String(f.value ?? "");
  }
  return `${label} ${op} ${value}`;
}

/** Encodes ad-hoc filters into a URL-safe string. */
export function encodeFilters(filters: ViewFilter[]): string {
  const json = JSON.stringify(filters);
  return typeof window === "undefined"
    ? Buffer.from(json, "utf8").toString("base64url")
    : btoa(unescape(encodeURIComponent(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeFilters(raw: string | undefined | null): ViewFilter[] | null {
  if (!raw) return null;
  try {
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    const json = typeof window === "undefined"
      ? Buffer.from(b64, "base64").toString("utf8")
      : decodeURIComponent(escape(atob(b64)));
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((f) => f && typeof f.field === "string" && typeof f.op === "string" && f.op in OPERATOR_LABELS);
  } catch {
    return null;
  }
}

export type BuiltinView = { key: string; name: string; filters: ViewFilter[]; requiresOwner?: boolean };

/** Built-in list views available on every object. */
export const BUILTIN_VIEWS: BuiltinView[] = [
  { key: "all", name: "All", filters: [] },
  { key: "mine", name: "My", filters: [{ field: "ownerId", op: "is_me" }], requiresOwner: true },
  { key: "new_this_week", name: "New This Week", filters: [{ field: "createdAt", op: "within_days", value: 7 }] },
  { key: "recent", name: "Recently Viewed", filters: [] },
];
