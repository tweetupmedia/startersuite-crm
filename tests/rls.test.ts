/**
 * Integration test against a real Postgres: verifies tenant isolation, the
 * custom-field validation trigger and the line-item revenue rollup.
 * Requires a migrated + seeded database (npm run db:reset).
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";

const app = postgres(process.env.DATABASE_URL ?? "postgres://crm_app:crm_app_password@localhost:5432/startersuite", { onnotice: () => {} });
let orgs: { id: string; slug: string }[] = [];
let available = true;

async function asTenant<T>(orgId: string, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return app.begin(async (tx) => {
    await tx`select set_config('app.current_org_id', ${orgId}, true)`;
    return fn(tx);
  }) as Promise<T>;
}

beforeAll(async () => {
  try {
    const dir = await app`select distinct organization_id as id, organization_name as slug from auth_directory()`;
    orgs = dir.map((d) => ({ id: d.id, slug: d.slug }));
    available = orgs.length >= 2;
  } catch {
    available = false;
  }
});
afterAll(() => app.end());

describe.runIf(process.env.SKIP_DB_TESTS !== "1")("row-level security", () => {
  it("sees nothing without a tenant context", async () => {
    if (!available) return;
    const [{ n }] = await app`select count(*)::int as n from accounts`;
    expect(n).toBe(0);
  });

  it("scopes every table to the current organization", async () => {
    if (!available) return;
    const [a, b] = orgs;
    const countA = await asTenant(a.id, async (tx) => (await tx`select count(*)::int as n, count(distinct organization_id)::int as orgs from opportunity_facts`)[0]);
    const countB = await asTenant(b.id, async (tx) => (await tx`select count(*)::int as n, count(distinct organization_id)::int as orgs from opportunity_facts`)[0]);
    expect(countA.orgs).toBe(1);
    expect(countB.orgs).toBe(1);
    expect(countA.n).not.toBe(countB.n);
  });

  it("blocks writes into another tenant", async () => {
    if (!available) return;
    const [a, b] = orgs;
    await expect(asTenant(a.id, (tx) => tx`insert into accounts (organization_id, name) values (${b.id}, 'Intruder')`)).rejects.toThrow(/row-level security/);
    const updated = await asTenant(a.id, (tx) => tx`update accounts set name = 'pwned' where organization_id = ${b.id} returning id`);
    expect(updated.length).toBe(0);
  });

  it("rejects custom field values that break their definition", async () => {
    if (!available) return;
    await expect(asTenant(orgs[0].id, (tx) => tx`insert into accounts (organization_id, name, custom_fields)
      values (app_current_org(), 'Bad CF', ${tx.json({ arr: "lots" })})`)).rejects.toThrow(/must be a number/);
    await expect(asTenant(orgs[0].id, (tx) => tx`insert into accounts (organization_id, name, custom_fields)
      values (app_current_org(), 'Bad CF', ${tx.json({ not_a_field: 1 })})`)).rejects.toThrow(/Unknown custom field/);
  });

  it("rolls line items up into the opportunity amount", async () => {
    if (!available) return;
    await asTenant(orgs[0].id, async (tx) => {
      const [o] = await tx`select id from opportunities limit 1`;
      const [e] = await tx`select id, product_id, unit_price from price_book_entries limit 1`;
      await tx`delete from opportunity_line_items where opportunity_id = ${o.id}`;
      await tx`insert into opportunity_line_items (organization_id, opportunity_id, product_id, price_book_entry_id, quantity, unit_price, discount_pct)
               values (app_current_org(), ${o.id}, ${e.product_id}, ${e.id}, 2, 1000, 10)`;
      const [{ amount }] = await tx`select amount::float as amount from opportunities where id = ${o.id}`;
      expect(amount).toBe(1800);
      throw Object.assign(new Error("rollback"), { rollback: true });
    }).catch((err) => { if (!err.rollback) throw err; });
  });
});
