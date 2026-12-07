/**
 * Validates and converts raw form/CSV input into typed values for a field.
 * Pure and client-safe so the same rules can run in the browser and on the server.
 */
import type { FieldDef } from "../objects";

export class ValidationError extends Error {
  constructor(public field: string, message: string) {
    super(message);
  }
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FieldValue = string | number | boolean | null;

export function coerceValue(field: FieldDef, raw: unknown): FieldValue {
  const fail = (msg: string): never => {
    throw new ValidationError(field.key, `${field.label}: ${msg}`);
  };
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) {
    if (field.required) fail("is required");
    return null;
  }
  const s = typeof raw === "string" ? raw.trim() : raw;

  switch (field.type) {
    case "number":
    case "currency":
    case "percent": {
      const n = typeof s === "number" ? s : Number(String(s).replace(/[$,%\s]/g, ""));
      if (!Number.isFinite(n)) fail("must be a number");
      if (field.type === "percent" && (n < 0 || n > 100)) fail("must be between 0 and 100");
      if ((field.type === "currency" || field.key === "employees") && n < 0) fail("cannot be negative");
      return n;
    }
    case "boolean": {
      if (typeof s === "boolean") return s;
      const v = String(s).toLowerCase();
      if (["true", "yes", "1", "y", "on"].includes(v)) return true;
      if (["false", "no", "0", "n", "off"].includes(v)) return false;
      return fail("must be yes or no");
    }
    case "date": {
      const v = String(s);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) fail("must be a date (YYYY-MM-DD)");
      return v;
    }
    case "datetime": {
      const d = new Date(String(s));
      if (Number.isNaN(d.getTime())) fail("must be a date and time");
      return d.toISOString();
    }
    case "email": {
      const v = String(s).toLowerCase();
      if (!EMAIL.test(v)) fail("must be a valid email address");
      return v;
    }
    case "url": {
      let v = String(s);
      if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
      try {
        new URL(v);
      } catch {
        fail("must be a valid URL");
      }
      return v;
    }
    case "picklist": {
      const v = String(s);
      const match = field.options?.find((o) => o.value === v || o.label.toLowerCase() === v.toLowerCase());
      if (!match) fail(`must be one of ${field.options?.map((o) => o.label).join(", ")}`);
      return match!.value;
    }
    case "reference":
    case "user": {
      const v = String(s);
      if (!UUID.test(v)) fail("must reference a record");
      return v;
    }
    default: {
      const v = String(s);
      if (v.length > 10000) fail("is too long");
      return v;
    }
  }
}
