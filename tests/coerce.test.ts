import { describe, expect, it } from "vitest";
import { coerceValue, ValidationError } from "@/lib/data/coerce";
import { OBJECTS } from "@/lib/objects";

const f = (obj: keyof typeof OBJECTS, key: string) => OBJECTS[obj].fields.find((x) => x.key === key)!;

describe("coerceValue", () => {
  it("parses formatted currency", () => expect(coerceValue(f("account", "annualRevenue"), "$4,500,000")).toBe(4500000));
  it("matches picklists by label", () => expect(coerceValue(f("opportunity", "stage"), "Closed Won")).toBe("closed_won"));
  it("requires required fields", () => expect(() => coerceValue(f("account", "name"), "  ")).toThrow(ValidationError));
  it("validates email", () => expect(() => coerceValue(f("contact", "email"), "nope")).toThrow(ValidationError));
  it("normalizes URLs", () => expect(coerceValue(f("account", "website"), "example.com")).toBe("https://example.com"));
  it("bounds percentages", () => expect(() => coerceValue(f("opportunity", "probability"), "120")).toThrow(ValidationError));
  it("parses booleans", () => expect(coerceValue(f("product", "isActive"), "yes")).toBe(true));
});
