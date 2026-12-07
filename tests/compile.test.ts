import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { OBJECTS, allFields, customFieldDefs } from "@/lib/objects";
import { compileSearch, compileWhere, FilterError } from "@/lib/query/compile";
import { decodeFilters, encodeFilters } from "@/lib/filters";

const dialect = new PgDialect();
const opp = OBJECTS.opportunity;
const acct = OBJECTS.account;
const custom = customFieldDefs([
  { key: "arr", label: "ARR", dataType: "currency", options: [], isRequired: false, helpText: null },
  { key: "funding_stage", label: "Funding Stage", dataType: "picklist", options: ["Seed", "Series A"], isRequired: false, helpText: null },
]);
const ctx = { userId: "11111111-1111-1111-1111-111111111111" };
const render = (s: ReturnType<typeof compileWhere>) => dialect.sqlToQuery(s!);

describe("filter compiler", () => {
  it("binds values as parameters and never inlines them", () => {
    const q = render(compileWhere(acct, allFields(acct), [{ field: "name", op: "contains", value: "x'; drop table accounts; --" }], "and", ctx));
    expect(q.sql).not.toContain("drop table");
    expect(q.params).toContain("%x'; drop table accounts; --%");
  });

  it("escapes LIKE wildcards in user input", () => {
    const q = render(compileWhere(acct, allFields(acct), [{ field: "name", op: "contains", value: "50%_off" }], "and", ctx));
    expect(q.params).toContain("%50\\%\\_off%");
  });

  it("combines filters with OR logic", () => {
    const q = render(compileWhere(opp, allFields(opp), [
      { field: "amount", op: "gte", value: 1000 },
      { field: "stage", op: "in", value: ["proposal", "negotiation"] },
    ], "or", ctx));
    expect(q.sql).toMatch(/\) or \(/);
    expect(q.params).toEqual([1000, "proposal", "negotiation"]);
  });

  it("casts JSONB custom fields by type", () => {
    const q = render(compileWhere(acct, allFields(acct, custom), [{ field: "cf.arr", op: "gt", value: 50000 }], "and", ctx));
    expect(q.sql).toContain("(t.custom_fields ->> $1)");
    expect(q.sql).toContain("::numeric");
    expect(q.params).toEqual(["arr", 50000]);
  });

  it("rejects picklist values outside the options", () => {
    expect(() => compileWhere(acct, allFields(acct, custom), [{ field: "cf.funding_stage", op: "in", value: ["Series Z"] }], "and", ctx)).toThrow(FilterError);
  });

  it("rejects unknown fields and bad values", () => {
    expect(() => compileWhere(acct, allFields(acct), [{ field: "password", op: "eq", value: "x" }], "and", ctx)).toThrow(FilterError);
    expect(() => compileWhere(opp, allFields(opp), [{ field: "amount", op: "gt", value: "lots" }], "and", ctx)).toThrow(FilterError);
    expect(() => compileWhere(opp, allFields(opp), [{ field: "closeDate", op: "eq", value: "tomorrow" }], "and", ctx)).toThrow(FilterError);
  });

  it("supports 'is me' and relative dates", () => {
    const q = render(compileWhere(opp, allFields(opp), [{ field: "ownerId", op: "is_me" }, { field: "createdAt", op: "within_days", value: 7 }], "and", ctx));
    expect(q.params).toEqual([ctx.userId, 7]);
    expect(q.sql).toContain("current_date -");
  });

  it("searches name expressions and search columns", () => {
    const q = dialect.sqlToQuery(compileSearch(OBJECTS.contact, "ava")!);
    expect(q.sql).toContain("t.email::text ilike");
    expect(q.sql).toContain("concat_ws");
  });
});

describe("URL filter encoding", () => {
  it("round-trips unicode filters", () => {
    const f = [{ field: "name", op: "contains" as const, value: "Café ✓" }];
    expect(decodeFilters(encodeFilters(f))).toEqual(f);
  });
  it("drops malformed input", () => {
    expect(decodeFilters("not-base64!!")).toBeNull();
  });
});
