import { describe, expect, it } from "vitest";
import { accountTypeFor, buildImportPlan, fieldKey, lifecycleFor, opportunityStageFor, type ApolloSnapshot } from "@/lib/import/apollo";

const snap = (over: Partial<ApolloSnapshot> = {}): ApolloSnapshot => ({
  fetchedAt: "2026-12-07T00:00:00Z",
  accounts: [], contacts: [], deals: [],
  accountStages: [{ id: "as1", name: "Cold" }, { id: "as2", name: "Current Client" }],
  contactStages: [{ id: "cs1", name: "Cold" }, { id: "cs2", name: "Interested" }],
  dealStages: [{ id: "ds1", name: "Proposal Sent" }, { id: "ds2", name: "Closed Won", is_won: true, is_closed: true }],
  users: [{ id: "u1", first_name: "Pat", last_name: "Lee", email: "pat@example.com" }],
  labels: [{ id: "l1", name: "Q4 targets" }],
  customFields: [{ id: "cf1", label: "Research Notes" }],
  ...over,
});
const opts = { fallbackUserEmailDomain: "acme.local" };

describe("Apollo stage mapping", () => {
  it("maps account stages to account types", () => {
    expect(accountTypeFor("Current Client")).toBe("customer");
    expect(accountTypeFor("Cold")).toBe("prospect");
    expect(accountTypeFor("Do Not Prospect")).toBe("prospect");
  });
  it("maps contact stages to lifecycle", () => {
    expect(lifecycleFor("Interested", null)).toBe("sql");
    expect(lifecycleFor("Not Interested", null)).toBe("lead");
    expect(lifecycleFor("Replied", null)).toBe("mql");
    expect(lifecycleFor("Cold", "customer")).toBe("customer");
  });
  it("maps deal stages using flags, names, then probability", () => {
    expect(opportunityStageFor({ id: "d", is_won: true }, undefined)).toBe("closed_won");
    expect(opportunityStageFor({ id: "d", is_closed: true }, undefined)).toBe("closed_lost");
    expect(opportunityStageFor({ id: "d" }, { id: "s", name: "Proposal Sent" })).toBe("proposal");
    expect(opportunityStageFor({ id: "d", probability: 85 }, { id: "s", name: "Stage 4" })).toBe("negotiation");
    expect(opportunityStageFor({ id: "d" }, undefined)).toBe("prospecting");
  });
  it("builds valid custom field keys", () => {
    expect(fieldKey("Research Notes", "x")).toBe("apollo_research_notes");
    expect(fieldKey("", "6a4c9c43e2fdee")).toMatch(/^apollo_[a-z0-9_]+$/);
    expect(fieldKey("Ünïcode & Stuff!!", "x")).toBe("apollo_unicode_stuff");
  });
});

describe("buildImportPlan", () => {
  it("maps accounts, contacts and deals and links them by Apollo id", () => {
    const plan = buildImportPlan(snap({
      accounts: [{ id: "a1", name: "Acme", domain: "WWW.Acme.com", account_stage_id: "as2", owner_id: "u1", label_ids: ["l1"], typed_custom_fields: { cf1: "Big fish" } }],
      contacts: [{ id: "c1", first_name: "Sam", last_name: "Ray", email: "SAM@acme.com", contact_stage_id: "cs2", account: { id: "a1" },
        phone_numbers: [{ sanitized_number: "+1555", type: "work_hq" }, { sanitized_number: "+1666", type: "mobile" }] }],
      deals: [{ id: "d1", name: "Acme pilot", amount: "12,500", account_id: "a1", opportunity_stage_id: "ds1", closed_date: "2027-01-15T00:00:00Z", opportunity_contact_roles: [{ contact_id: "c1" }] }],
    }), opts);
    const [a] = plan.accounts;
    expect(a).toMatchObject({ name: "Acme", domain: "acme.com", type: "customer", ownerApolloId: "u1" });
    expect(a.custom).toMatchObject({ apollo_id: "a1", apollo_stage: "Current Client", apollo_lists: "Q4 targets", apollo_research_notes: "Big fish" });
    const [c] = plan.contacts;
    expect(c).toMatchObject({ accountApolloId: "a1", email: "sam@acme.com", phone: "+1555", mobile: "+1666", lifecycleStage: "customer" });
    const [o] = plan.opportunities;
    expect(o).toMatchObject({ accountApolloId: "a1", primaryContactApolloId: "c1", amount: 12500, stage: "proposal", closeDate: "2027-01-15" });
    const keys = plan.fieldDefs.map((d) => `${d.object}.${d.key}`);
    expect(keys).toContain("account.apollo_research_notes");
    expect(plan.fieldDefs.find((d) => d.object === "account" && d.key === "apollo_stage")?.options).toEqual(["Cold", "Current Client"]);
  });

  it("dedupes domains and emails, and synthesizes missing accounts", () => {
    const plan = buildImportPlan(snap({
      accounts: [{ id: "a1", name: "Uni", domain: "uni.com" }, { id: "a2", name: "Uni PLC", domain: "uni.com" }],
      contacts: [
        { id: "c1", last_name: "One", email: "x@uni.com", account: { id: "a9", name: "Ghost Co", domain: "ghost.io" } },
        { id: "c2", last_name: "Two", email: "x@uni.com" },
        { id: "c3", first_name: "Mono", email: "bad-email" },
      ],
    }), opts);
    expect(plan.accounts.map((a) => a.domain)).toEqual(["uni.com", null, "ghost.io"]);
    expect(plan.contacts.map((c) => c.email)).toEqual(["x@uni.com", null, null]);
    expect(plan.contacts[2]).toMatchObject({ firstName: null, lastName: "Mono" });
    expect(plan.warnings.length).toBe(3);
  });

  it("skips deals without an account and ignores unknown owners", () => {
    const plan = buildImportPlan(snap({
      accounts: [{ id: "a1", name: "Acme", owner_id: "someone-else" }],
      deals: [{ id: "d1", name: "Orphan" }, { id: "d2", account_id: "a1", is_won: true, amount: 5000, actual_close_date: "2026-11-01", probability: 40 }],
    }), opts);
    expect(plan.accounts[0].ownerApolloId).toBeNull();
    expect(plan.opportunities).toHaveLength(1);
    expect(plan.opportunities[0]).toMatchObject({ stage: "closed_won", probability: null, closeDate: "2026-11-01", name: "Acme deal" });
  });
});
