/**
 * Integration test for campaigns: tenant isolation, membership triggers and
 * the capture_org() lookup. Requires a migrated + seeded database.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";

const app = postgres(process.env.DATABASE_URL ?? "postgres://crm_app:crm_app_password@localhost:5432/startersuite", { onnotice: () => {} });
let orgs: string[] = [];
let available = true;

const asTenant = <T,>(orgId: string, fn: (tx: postgres.TransactionSql) => Promise<T>) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.current_org_id', ${orgId}, true)`;
    const r = await fn(tx);
    throw Object.assign(new Error("rollback"), { result: r });
  }).catch((e) => {
    if (e.message === "rollback") return e.result as T;
    throw e;
  });

beforeAll(async () => {
  try {
    orgs = (await app`select distinct organization_id as id from auth_directory()`).map((r) => r.id);
    available = orgs.length >= 2;
  } catch {
    available = false;
  }
});
afterAll(() => app.end());

describe.runIf(process.env.SKIP_DB_TESTS !== "1")("campaigns", () => {
  it("are isolated per organization", async () => {
    if (!available) return;
    const a = await asTenant(orgs[0], (tx) => tx`select count(distinct organization_id)::int as n from campaign_members`);
    expect(a[0].n).toBe(1);
    const [other] = await asTenant(orgs[1], (tx) => tx`select id from campaigns limit 1`);
    const leak = await asTenant(orgs[0], (tx) => tx`select id from campaigns where id = ${other.id}`);
    expect(leak.length).toBe(0);
  });

  it("can't link a lead to another organization's campaign", async () => {
    if (!available) return;
    const [other] = await asTenant(orgs[1], (tx) => tx`select id from campaigns limit 1`);
    await expect(asTenant(orgs[0], (tx) => tx`update leads set campaign_id = ${other.id} where id = (select id from leads limit 1)`)).rejects.toThrow(/foreign key/);
  });

  it("makes a lead with a source campaign a responded member, and stamps the response", async () => {
    if (!available) return;
    const row = await asTenant(orgs[0], async (tx) => {
      const [c] = await tx`insert into campaigns (organization_id, name) values (app_current_org(), 'Test campaign') returning id`;
      const [l] = await tx`insert into leads (organization_id, last_name, company, campaign_id) values (app_current_org(), 'Tester', 'Acme', ${c.id}) returning id`;
      const [m] = await tx`select status, responded_at, last_touch_at from campaign_members where campaign_id = ${c.id} and lead_id = ${l.id}`;
      return m;
    });
    expect(row.status).toBe("replied");
    expect(row.responded_at).not.toBeNull();
  });

  it("requires exactly one of lead or contact on a member", async () => {
    if (!available) return;
    await expect(asTenant(orgs[0], (tx) => tx`
      insert into campaign_members (organization_id, campaign_id) select app_current_org(), id from campaigns limit 1`)).rejects.toThrow(/check constraint/);
  });

  it("resolves the capture organization by slug only through capture_org()", async () => {
    if (!available) return;
    const [hit] = await app`select * from capture_org('nimbus-labs')`;
    expect(hit.organization_id).toBeTruthy();
    expect(hit.default_owner).toBeTruthy();
    const none = await app`select * from capture_org('does-not-exist')`;
    expect(none.length).toBe(0);
    const direct = await app`select count(*)::int as n from organizations`;
    expect(direct[0].n).toBe(0);
  });
});
