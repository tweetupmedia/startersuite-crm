/**
 * Import an Apollo.io workspace (saved accounts, contacts, deals) into a
 * StarterSuite CRM tenant. Safe to re-run: records are matched on their Apollo
 * id (custom field apollo_id) and updated in place.
 *
 *   # Pull straight from Apollo (0-credit endpoints only) and import:
 *   APOLLO_API_KEY=... npm run import:apollo -- --org-slug acme --org-name "Acme"
 *
 *   # Save what Apollo returned, then import it later or elsewhere:
 *   APOLLO_API_KEY=... npm run import:apollo -- --snapshot-out ./apollo-snapshot.json --dry-run
 *   npm run import:apollo -- --from ./apollo-snapshot.json --org-slug acme --org-name "Acme"
 *
 * Flags:
 *   --org-slug <slug>      tenant to import into (created if missing). Required unless --dry-run.
 *   --org-name <name>      display name when the tenant is created (default: the slug)
 *   --from <file.json>     read an ApolloSnapshot file instead of calling Apollo
 *   --snapshot-out <file>  write the fetched snapshot to disk (contains personal data: keep it private)
 *   --limit <n>            only fetch the first n records of each type (for trial runs)
 *   --dry-run              build the plan and print counts, write nothing to the database
 *   --if-configured        build-time mode (vercel-build): run only when APOLLO_API_KEY and
 *                          APOLLO_IMPORT_ORG_SLUG are set, and never fail the build
 *
 * Env: APOLLO_IMPORT_ORG_SLUG / APOLLO_IMPORT_ORG_NAME stand in for --org-slug / --org-name.
 *
 * Uses the owner connection (DATABASE_ADMIN_URL, or DATABASE_URL_UNPOOLED on Vercel + Neon) like the seed script. Note: `npm run db:seed`
 * truncates every tenant, including imported ones; re-run this import after reseeding.
 */
import "dotenv/config";
import { readFile, writeFile } from "node:fs/promises";
import postgres from "postgres";
import { adminDatabaseUrl } from "../src/db/urls";
import { buildImportPlan, type ApolloSnapshot, type ImportPlan } from "../src/lib/import/apollo";

// ---------------------------------------------------------------------------
// Args
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const opt = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const ifConfigured = flag("if-configured");
const orgSlug = opt("org-slug") ?? process.env.APOLLO_IMPORT_ORG_SLUG;
const orgName = opt("org-name") ?? process.env.APOLLO_IMPORT_ORG_NAME ?? orgSlug;
const fromFile = opt("from");
const snapshotOut = opt("snapshot-out");
const limit = opt("limit") ? Number(opt("limit")) : Infinity;
const dryRun = flag("dry-run");

// ---------------------------------------------------------------------------
// Apollo client. Every endpoint used here costs 0 credits: they read records
// already saved in the team's Apollo workspace, never Apollo's people database.
// ---------------------------------------------------------------------------
const API = "https://api.apollo.io/api/v1";

async function apollo<T>(method: "GET" | "POST", path: string, body?: Record<string, unknown>): Promise<T> {
  const key = process.env.APOLLO_API_KEY;
  if (!key) throw new Error("APOLLO_API_KEY is not set (or pass --from <snapshot.json>).");
  for (let attempt = 0; ; attempt++) {
    const url = method === "GET" && body ? `${API}${path}?${new URLSearchParams(Object.entries(body).map(([k, v]) => [k, String(v)]))}` : `${API}${path}`;
    const res = await fetch(url, {
      method,
      headers: { "x-api-key": key, "content-type": "application/json", "cache-control": "no-cache" },
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
    });
    if (res.status === 429 && attempt < 5) {
      const wait = Number(res.headers.get("retry-after") ?? 0) * 1000 || 2000 * 2 ** attempt;
      console.warn(`  rate limited on ${path}, retrying in ${Math.round(wait / 1000)}s`);
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    if (!res.ok) throw new Error(`Apollo ${method} ${path} failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
    return (await res.json()) as T;
  }
}

async function paginate<T>(method: "GET" | "POST", path: string, key: string, extra: Record<string, unknown> = {}): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= 500 && out.length < limit; page++) {
    const data = await apollo<Record<string, unknown> & { pagination?: { total_pages?: number; total_entries?: number } }>(method, path, { ...extra, page, per_page: 100 });
    const rows = (data[key] as T[] | undefined) ?? [];
    out.push(...rows);
    const total = data.pagination?.total_pages ?? 1;
    process.stdout.write(`\r  ${path}: ${out.length}/${data.pagination?.total_entries ?? out.length}`);
    if (page >= total || rows.length === 0) break;
  }
  process.stdout.write("\n");
  return out.slice(0, limit);
}

async function optional<T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    console.warn(`  could not read ${label} (${(e as Error).message.slice(0, 120)}); continuing without it`);
    return fallback;
  }
}

async function fetchSnapshot(): Promise<ApolloSnapshot> {
  console.log("Reading Apollo workspace (0-credit endpoints)...");
  const [accountStages, contactStages, dealStages, labels, customFields, users] = await Promise.all([
    optional("account stages", async () => (await apollo<{ account_stages: ApolloSnapshot["accountStages"] }>("GET", "/account_stages")).account_stages, []),
    optional("contact stages", async () => (await apollo<{ contact_stages: ApolloSnapshot["contactStages"] }>("GET", "/contact_stages")).contact_stages, []),
    optional("deal stages", async () => (await apollo<{ opportunity_stages: ApolloSnapshot["dealStages"] }>("GET", "/opportunity_stages")).opportunity_stages, []),
    optional("lists", async () => {
      const r = await apollo<ApolloSnapshot["labels"] | { labels: ApolloSnapshot["labels"] }>("GET", "/labels");
      return Array.isArray(r) ? r : r.labels;
    }, []),
    optional("custom fields", async () => (await apollo<{ typed_custom_fields: ApolloSnapshot["customFields"] }>("GET", "/typed_custom_fields")).typed_custom_fields, []),
    optional("users", () => paginate<ApolloSnapshot["users"][number]>("GET", "/users/search", "users"), []),
  ]);
  const accounts = await paginate<ApolloSnapshot["accounts"][number]>("POST", "/accounts/search", "accounts", { sort_by_field: "account_created_at", sort_ascending: true });
  const contacts = await paginate<ApolloSnapshot["contacts"][number]>("POST", "/contacts/search", "contacts", { sort_by_field: "contact_created_at", sort_ascending: true });
  const deals = await paginate<ApolloSnapshot["deals"][number]>("GET", "/opportunities/search", "opportunities", { sort_by_field: "opportunity_created_at", sort_ascending: "true" });
  return { fetchedAt: new Date().toISOString(), accounts, contacts, deals, accountStages, contactStages, dealStages, users, labels, customFields };
}

// ---------------------------------------------------------------------------
// Database writes
// ---------------------------------------------------------------------------
type Tx = postgres.TransactionSql;

async function apolloIndex(tx: Tx, table: "accounts" | "contacts" | "opportunities", orgId: string) {
  const rows = await tx.unsafe<{ id: string; apollo_id: string }[]>(
    `select id, custom_fields->>'apollo_id' as apollo_id from ${table} where organization_id = $1 and custom_fields ? 'apollo_id'`, [orgId]);
  return new Map(rows.map((r) => [r.apollo_id, r.id]));
}

async function writePlan(sql: postgres.Sql, plan: ImportPlan, slug: string, name: string) {
  return sql.begin(async (tx) => {
    const [org] = await tx<{ id: string }[]>`insert into organizations (name, slug) values (${name}, ${slug})
      on conflict (slug) do update set slug = excluded.slug returning id`;
    const orgId = org.id;

    // Users. Owners that Apollo did not list stay unassigned; the first user becomes admin.
    const existingUsers = await tx<{ id: string; email: string }[]>`select id, email from users where organization_id = ${orgId}`;
    const userIds = new Map<string, string>();
    const toCreate = plan.users.length ? plan.users : [{ apolloId: "", fullName: "Apollo Import", email: `import@${slug}.local`, title: null }];
    for (const [i, u] of toCreate.entries()) {
      const hit = existingUsers.find((e) => e.email.toLowerCase() === u.email.toLowerCase());
      const id = hit?.id ?? (await tx<{ id: string }[]>`insert into users (organization_id, full_name, email, role)
        values (${orgId}, ${u.fullName}, ${u.email}, ${existingUsers.length === 0 && i === 0 ? "admin" : "rep"}) returning id`)[0].id;
      if (u.apolloId) userIds.set(u.apolloId, id);
    }
    const uid = (apolloId: string | null) => (apolloId ? userIds.get(apolloId) ?? null : null);

    // Custom field definitions: create missing ones, widen picklist options on existing ones.
    const [{ max }] = await tx<{ max: number }[]>`select coalesce(max(position), 0)::int as max from custom_field_definitions where organization_id = ${orgId}`;
    for (const [i, d] of plan.fieldDefs.entries()) {
      await tx`insert into custom_field_definitions (organization_id, object_type, key, label, data_type, options, position, help_text)
        values (${orgId}, ${d.object}, ${d.key}, ${d.label}, ${d.dataType}, ${tx.json(d.options)}, ${max + i + 1}, 'Imported from Apollo')
        on conflict (organization_id, object_type, key) do update
          set options = (select coalesce(jsonb_agg(distinct v), '[]'::jsonb) from jsonb_array_elements(custom_field_definitions.options || excluded.options) v)
          where custom_field_definitions.data_type = 'picklist'`;
    }

    const merge = (custom: Record<string, string>) => tx.json(custom);
    const counts = { accounts: [0, 0], contacts: [0, 0], opportunities: [0, 0] };

    // Accounts. Domain is unique per tenant, so a domain already used by a non-Apollo row is dropped.
    const accIdx = await apolloIndex(tx, "accounts", orgId);
    const takenDomains = new Map((await tx<{ id: string; domain: string }[]>`select id, domain::text from accounts where organization_id = ${orgId} and domain is not null`).map((r) => [r.domain.toLowerCase(), r.id]));
    for (const a of plan.accounts) {
      const existing = accIdx.get(a.apolloId);
      const holder = a.domain ? takenDomains.get(a.domain) : undefined;
      const domain = holder && holder !== existing ? null : a.domain;
      if (existing) {
        await tx`update accounts set name = ${a.name}, domain = ${domain}, website = coalesce(${a.website}, website), industry = coalesce(${a.industry}, industry),
            type = ${a.type}, employees = coalesce(${a.employees}, employees), annual_revenue = coalesce(${a.annualRevenue}, annual_revenue),
            phone = coalesce(${a.phone}, phone), billing_city = coalesce(${a.billingCity}, billing_city), billing_country = coalesce(${a.billingCountry}, billing_country),
            owner_id = ${uid(a.ownerApolloId)}, custom_fields = custom_fields || ${merge(a.custom)}
          where organization_id = ${orgId} and id = ${existing}`;
        counts.accounts[1]++;
      } else {
        const [{ id }] = await tx<{ id: string }[]>`insert into accounts (organization_id, name, domain, website, industry, type, employees, annual_revenue,
            phone, billing_city, billing_country, owner_id, created_by, custom_fields, created_at)
          values (${orgId}, ${a.name}, ${domain}, ${a.website}, ${a.industry}, ${a.type}, ${a.employees}, ${a.annualRevenue},
            ${a.phone}, ${a.billingCity}, ${a.billingCountry}, ${uid(a.ownerApolloId)}, ${uid(a.ownerApolloId)}, ${merge(a.custom)}, ${a.createdAt ?? new Date().toISOString()})
          returning id`;
        accIdx.set(a.apolloId, id);
        counts.accounts[0]++;
      }
      if (domain) takenDomains.set(domain, accIdx.get(a.apolloId)!);
    }

    // Contacts. Email is unique per tenant, so an email already used by another row is dropped.
    const conIdx = await apolloIndex(tx, "contacts", orgId);
    const takenEmails = new Map((await tx<{ id: string; email: string }[]>`select id, email::text from contacts where organization_id = ${orgId} and email is not null`).map((r) => [r.email.toLowerCase(), r.id]));
    for (const c of plan.contacts) {
      const existing = conIdx.get(c.apolloId);
      const holder = c.email ? takenEmails.get(c.email) : undefined;
      const email = holder && holder !== existing ? null : c.email;
      const accountId = c.accountApolloId ? accIdx.get(c.accountApolloId) ?? null : null;
      if (existing) {
        await tx`update contacts set account_id = ${accountId}, first_name = ${c.firstName}, last_name = ${c.lastName}, email = ${email},
            phone = coalesce(${c.phone}, phone), mobile = coalesce(${c.mobile}, mobile), title = ${c.title}, lifecycle_stage = ${c.lifecycleStage},
            mailing_city = coalesce(${c.mailingCity}, mailing_city), mailing_country = coalesce(${c.mailingCountry}, mailing_country),
            linkedin_url = coalesce(${c.linkedinUrl}, linkedin_url), owner_id = ${uid(c.ownerApolloId)}, custom_fields = custom_fields || ${merge(c.custom)}
          where organization_id = ${orgId} and id = ${existing}`;
        counts.contacts[1]++;
      } else {
        const [{ id }] = await tx<{ id: string }[]>`insert into contacts (organization_id, account_id, first_name, last_name, email, phone, mobile, title,
            lifecycle_stage, mailing_city, mailing_country, linkedin_url, owner_id, created_by, custom_fields, created_at)
          values (${orgId}, ${accountId}, ${c.firstName}, ${c.lastName}, ${email}, ${c.phone}, ${c.mobile}, ${c.title},
            ${c.lifecycleStage}, ${c.mailingCity}, ${c.mailingCountry}, ${c.linkedinUrl}, ${uid(c.ownerApolloId)}, ${uid(c.ownerApolloId)},
            ${merge(c.custom)}, ${c.createdAt ?? new Date().toISOString()})
          returning id`;
        conIdx.set(c.apolloId, id);
        counts.contacts[0]++;
      }
      if (email) takenEmails.set(email, conIdx.get(c.apolloId)!);
    }

    // Opportunities. Inserting at the final stage lets the stage trigger fill probability and
    // forecast category, and does not fire the stage-change follow-up task (that is update-only).
    const oppIdx = await apolloIndex(tx, "opportunities", orgId);
    for (const o of plan.opportunities) {
      const accountId = accIdx.get(o.accountApolloId)!;
      const contactId = o.primaryContactApolloId ? conIdx.get(o.primaryContactApolloId) ?? null : null;
      const existing = oppIdx.get(o.apolloId);
      if (existing) {
        await tx`update opportunities set account_id = ${accountId}, primary_contact_id = ${contactId}, name = ${o.name}, stage = ${o.stage},
            amount = ${o.amount}, probability = coalesce(${o.probability}, probability), close_date = ${o.closeDate}, closed_at = ${o.closedAt},
            lead_source = ${o.leadSource}, next_step = ${o.nextStep}, description = ${o.description}, owner_id = ${uid(o.ownerApolloId)},
            custom_fields = custom_fields || ${merge(o.custom)}
          where organization_id = ${orgId} and id = ${existing}`;
        counts.opportunities[1]++;
      } else {
        const [{ id }] = await tx<{ id: string }[]>`insert into opportunities (organization_id, account_id, primary_contact_id, name, stage, amount,
            close_date, closed_at, lead_source, next_step, description, owner_id, created_by, custom_fields, created_at)
          values (${orgId}, ${accountId}, ${contactId}, ${o.name}, ${o.stage}, ${o.amount},
            ${o.closeDate}, ${o.closedAt}, ${o.leadSource}, ${o.nextStep}, ${o.description},
            ${uid(o.ownerApolloId)}, ${uid(o.ownerApolloId)}, ${merge(o.custom)}, ${o.createdAt ?? new Date().toISOString()})
          returning id`;
        // The insert trigger always applies the stage's default probability; keep Apollo's if it had one.
        if (o.probability !== null) await tx`update opportunities set probability = ${o.probability} where organization_id = ${orgId} and id = ${id}`;
        oppIdx.set(o.apolloId, id);
        counts.opportunities[0]++;
      }
    }
    return counts;
  });
}

// ---------------------------------------------------------------------------
async function main() {
  if (ifConfigured && (!process.env.APOLLO_API_KEY || !orgSlug)) {
    console.log("Apollo import skipped (set APOLLO_API_KEY and APOLLO_IMPORT_ORG_SLUG to enable).");
    return;
  }
  if (!dryRun && !orgSlug) throw new Error("--org-slug is required (or use --dry-run).");
  const snap: ApolloSnapshot = fromFile ? JSON.parse(await readFile(fromFile, "utf8")) : await fetchSnapshot();
  if (snapshotOut) {
    await writeFile(snapshotOut, JSON.stringify(snap, null, 2), { mode: 0o600 });
    console.log(`Snapshot written to ${snapshotOut} (contains personal data; do not commit it).`);
  }
  const plan = buildImportPlan(snap, { fallbackUserEmailDomain: `${orgSlug ?? "apollo"}.local` });
  console.log(`Plan: ${plan.users.length} users, ${plan.accounts.length} accounts, ${plan.contacts.length} contacts, ${plan.opportunities.length} opportunities, ${plan.fieldDefs.length} custom fields`);
  if (plan.warnings.length) {
    console.log(`${plan.warnings.length} warnings:`);
    for (const w of plan.warnings.slice(0, 20)) console.log(`  - ${w}`);
    if (plan.warnings.length > 20) console.log(`  ... and ${plan.warnings.length - 20} more`);
  }
  if (dryRun) return;
  const sql = postgres(adminDatabaseUrl(), { onnotice: () => {}, max: 1 });
  try {
    const c = await writePlan(sql, plan, orgSlug!, orgName!);
    console.log(`Imported into "${orgName}" (${orgSlug}):`);
    for (const [k, [ins, upd]] of Object.entries(c)) console.log(`  ${k}: ${ins} created, ${upd} updated`);
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(`Apollo import failed: ${e instanceof Error ? e.message : e}`);
  // In build mode a failed import must not take the whole deploy down; the app still works without it.
  process.exit(ifConfigured ? 0 : 1);
});
