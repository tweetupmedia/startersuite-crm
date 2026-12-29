# StarterSuite CRM

A CRM for startups: a relational data graph of Accounts, Contacts, Leads, Opportunities, Campaigns, Products, Price Books, Cases and Activities, with metadata-driven list views, a three-column record workspace, a pipeline board, marketing attribution and revenue analytics.

**Direction:** the CRM is first an internal tool for our own sales and marketing team, and will be adapted for clients later. It runs as one workspace; the multi-tenant groundwork (organization ids, row-level security) stays in place so the client edition doesn't need a rewrite.

| Pipeline board | Campaign outreach | What Converts |
| --- | --- | --- |
| ![Pipeline](docs/screenshots/pipeline.png) | ![Campaign](docs/screenshots/campaign.png) | ![Marketing report](docs/screenshots/marketing.png) |

![List view](docs/screenshots/list-view.png)

| Record detail | Revenue analytics |
| --- | --- |
| ![Record detail](docs/screenshots/record-detail.png) | ![Analytics](docs/screenshots/analytics.png) |

## Stack

- **Next.js 16** (App Router, Server Components, Server Actions), **TypeScript**, **Tailwind CSS 4**
- **TanStack Table** for list views, **Recharts** for dashboards
- **PostgreSQL 16** with row-level security, **Drizzle ORM** (postgres.js driver)
- **Vitest** for unit and database integration tests

## Quick start

```bash
cp .env.example .env          # adjust the URLs if your Postgres differs
createdb startersuite         # PostgreSQL 15+ (uses ON DELETE SET NULL (col))
npm install
npm run db:reset              # migrate + seed two demo organizations
npm run dev                   # http://localhost:3000
```

The demo has no login. Use the user menu in the top-right to switch between seeded users in **Nimbus Labs** (rich dataset) and **Orbit Health** (small dataset), and watch every screen change tenant. Custom fields can only be added by admins (Avery Chen, Morgan Lee).

| Script | What it does |
| --- | --- |
| `npm run db:migrate` | Applies `db/migrations/*.sql` and provisions the RLS-restricted app role |
| `npm run db:seed` | Wipes and reseeds the two demo tenants (deterministic) |
| `npm test` | Filter compiler + validation unit tests, and RLS / trigger integration tests |
| `npm run lint` | Type-check |

## Sales

- **Pipeline board** (`/pipeline`): one column per stage with count, total and weighted total. Drag a card to change its stage; stage defaults and the follow-up task trigger apply exactly as on the record page. Overdue close dates show in red. Filter by owner, search, show all closed deals. A **lead board** (`/pipeline/leads`) does the same for lead status; converting still goes through Convert on the lead.
- **Lead capture** (`POST /api/v1/leads`, setup at Setup → Lead capture): website forms and tools like Zapier create leads. A repeat email adds a note to the existing lead or contact instead of a duplicate. Submissions can name a `campaign` (or `utm_campaign`) for attribution.

| Env var | Purpose |
| --- | --- |
| `LEAD_CAPTURE_ORG_SLUG` | Organization that receives captured leads (our workspace) |
| `LEAD_CAPTURE_API_KEY` | Bearer key for server-to-server calls |
| `LEAD_CAPTURE_ALLOWED_ORIGINS` | Comma-separated origins whose browser forms are accepted without the key |

With Vercel Authentication on, the endpoint also needs a deployment protection exception (or a protection bypass) to be reachable from the website.

## Marketing

- **Campaigns** (`/campaigns`): channel, status, dates, budget, actual cost, expected revenue. Each campaign tracks its **outreach**: leads and contacts as members with a status (Targeted, Sent, Opened, Replied, Meeting booked, Unsubscribed, Bounced). Add people from any Leads or Contacts list (select rows, or "Add all" for everything in the current view); update statuses one by one or in bulk. People who unsubscribed from any campaign, or in Apollo, are left out when you add a list.
- **Attribution:** leads and opportunities carry a Source Campaign. Converting a lead carries it to the new opportunity. A lead created with a campaign also becomes a responded member of it.
- **What Converts** (`/marketing`): per campaign, people reached, response rate, leads, conversions, deals, pipeline, won revenue, spend, cost per lead and return; a lead-source funnel (lead to qualified to converted to won); and new leads by month.

## Importing from Apollo.io

`npm run import:apollo` loads an Apollo workspace's saved accounts, contacts and deals into a tenant (created if missing). It only calls Apollo endpoints that cost 0 credits, and re-running it updates records in place, matched on the Apollo id.

```bash
APOLLO_API_KEY=... npm run import:apollo -- --org-slug acme --org-name "Acme" --dry-run   # preview counts
APOLLO_API_KEY=... npm run import:apollo -- --org-slug acme --org-name "Acme"
npm run import:apollo -- --from apollo-snapshot.json --org-slug acme                      # replay a saved snapshot
```

| Apollo | CRM |
| --- | --- |
| Account (name, domain, owner, created) | Account; stage Current Client becomes type Customer, everything else Prospect |
| Contact (name, title, email, phones, LinkedIn, city, country) | Contact linked to its account; stage maps to lifecycle (Interested to SQL, Replied to MQL, else Lead; Customer if the account is a client) |
| Deal (name, amount, stage, close date, contact roles) | Opportunity; won/closed flags win, then stage name, then probability |
| Stage names, lists, email status, state, company name, every Apollo custom field | JSONB custom fields prefixed `apollo_`, with definitions created automatically |

On Vercel, `vercel-build` runs the import after migrations whenever `APOLLO_API_KEY` and `APOLLO_IMPORT_ORG_SLUG` (plus optional `APOLLO_IMPORT_ORG_NAME`) are set, so each deploy refreshes the tenant. A failed import is logged and does not fail the build. Real contact data should only go on a deployment that has Vercel Authentication or password protection turned on, because the demo has no login.

Duplicate domains or emails (unique per tenant) are imported without the duplicate value and reported as warnings. `--snapshot-out` saves the raw Apollo data; it contains personal data, so it is git-ignored. `npm run db:seed` truncates every tenant, so re-run the import after reseeding.

## Architecture

### Multi-tenancy

- Every tenant table has `organization_id`. RLS policies (`ENABLE` + `FORCE`) compare it with `app.current_org_id`, which `withTenant()` in `src/db/client.ts` sets with `set_config(..., true)` at the start of each transaction. No context means no rows.
- The app connects as `crm_app`, a role that owns nothing and has `NOBYPASSRLS`. Migrations and seeding use the owner connection.
- Child tables reference parents through **composite `(organization_id, id)` foreign keys**, so a contact can't be linked to another tenant's account even by a bug that bypasses RLS.
- The analytics view `opportunity_facts` is created `WITH (security_invoker = true)` so it obeys the caller's policies.
- Personal list views have an extra restrictive policy: only their owner sees them.

### Data model (`db/migrations/0001_core_schema.sql`)

```
Organization ─┬─ User
              ├─ Account ──┬─ Contact ───────────┐
              │            ├─ Opportunity ─┬─ Line Item ── Price Book Entry ─┬─ Product
              │            │               └─ (Price Book) ──────────────────┴─ Price Book
              │            └─ Case
              ├─ Lead ──(convert)──▶ Account + Contact + Opportunity
              └─ Activity (email, call, event, task, note) → any of Account / Contact / Lead / Opportunity / Case
```

- **Activities** use real nullable FK columns per parent (with a `num_nonnulls >= 1` check) instead of an unenforceable `(related_type, related_id)` pair. Account timelines roll up activity from their contacts, opportunities and cases.
- **Custom fields** live in a `custom_fields JSONB` column on every object, described by `custom_field_definitions`. A trigger rejects unknown keys and values whose type doesn't match (number, boolean, date, picklist options…). GIN indexes keep filtering fast.
- **Triggers** maintain `updated_at`, stage defaults (probability, forecast category, `closed_at`, and close date set to today when a deal closes), the **line-item → opportunity amount rollup**, case/task closure timestamps, and a workflow rule: **when an opportunity changes stage, a follow-up task is created**.

### Metadata-driven UI (`src/lib/objects.ts`)

Each object is described once: fields, types, picklists, groups, default columns, highlights, stage path and related lists. List views, filters, the create modal, inline editing, CSV import mapping and related lists are generated from it, and tenant custom fields are merged in as first-class fields (`cf.<key>`).

### List views

- Built-in views (All, My, New This Week, Recently Viewed) plus saved **personal or shared** views with filters, AND/OR logic, columns, sort and pinning.
- Filter, sort, search, columns and paging live in the URL, so any state is shareable; unsaved edits show as **Modified** with Save / Save as new / Reset.
- `src/lib/query/compile.ts` compiles filters to parameterized SQL. Column names come only from metadata; values are always bound parameters.
- Bulk actions (change owner, delete), CSV import with column mapping and per-row error reporting (sent in small batches; each row runs in its own savepoint).

### Record workspace

- **Left:** collapsible property groups with click-to-edit fields, validation and ownership.
- **Center:** composer tabs (Email, Log a Call, New Event, New Task, Note), type filters, a "conversations only" insight toggle, and a timeline grouped into Upcoming & Overdue and by month.
- **Right:** related-list cards with counts, quick create, hover previews and "View all" links into a pre-filtered list. Opportunities get a Products card (price book entries → line items), and Products / Price Books manage their prices from either side.
- Leads, Opportunities and Cases show a stage path; Leads convert into Account + Contact + Opportunity in a single transaction, carrying their activity history over.

### Revenue analytics

KPI tiles, revenue trend, 6-month forecast by category, open pipeline by stage, sales performance by rep, and two **ROLLUP** reports with subtotals and grand totals: top accounts by industry, and revenue by product family (Price Book Entry → Line Item → Opportunity). Filter by date range and rep.

## Not in this MVP

These are in the product brief and the schema leaves room for them; they need external accounts or more design:

- Real authentication (the session module in `src/lib/session.ts` is the only thing to replace)
- Two-way Gmail/Outlook and calendar sync (emails are logged, not sent)
- Webhook/API layer for lead capture forms and a configurable workflow builder (one stage-change rule ships as a trigger)
- Quotes, Forecasts and Calendar tabs; custom objects (custom fields are supported)

## Deploying to Vercel (live demo)

1. Create a Vercel project from this repo and add a Neon Postgres database from the Vercel Marketplace (Storage tab). It injects `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
2. Add env vars `APP_DB_PASSWORD` (random) and `SESSION_SECRET` (random).
3. Deploy. The `vercel-build` script runs migrations (creating the RLS-restricted `crm_app` role), seeds the demo tenants only if the database is empty, then builds Next.js.
