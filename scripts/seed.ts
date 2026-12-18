/**
 * Seeds two demo tenants with realistic, deterministic data.
 *   npm run db:seed
 * Runs as the admin role (bypasses RLS) and wipes existing tenant data first.
 *   npm run db:seed -- --if-empty   only seed when no organizations exist (used by Vercel builds)
 */
import "dotenv/config";
import postgres from "postgres";
import { adminDatabaseUrl } from "../src/db/urls";

const sql = postgres(adminDatabaseUrl(), { onnotice: () => {} });

// Deterministic PRNG so every seed produces the same dataset.
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const chance = (p: number) => rand() < p;
const DAY = 86400000;
const daysFromNow = (d: number) => new Date(Date.now() + d * DAY);
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

const FIRST = ["Ava", "Liam", "Maya", "Noah", "Zara", "Ethan", "Priya", "Lucas", "Amara", "Diego", "Hana", "Omar", "Elena", "Kai", "Nia", "Mateo", "Sofia", "Arjun", "Leah", "Felix", "Ines", "Theo", "Yara", "Jonas", "Mei", "Ravi", "Chloe", "Tariq", "Grace", "Ivan"];
const LAST = ["Nguyen", "Okoro", "Silva", "Kowalski", "Haddad", "Larsen", "Mehta", "Rossi", "Tanaka", "Moreau", "Adeyemi", "Fischer", "Costa", "Novak", "Ibrahim", "Lindqvist", "Park", "Garcia", "Byrne", "Sato", "Mensah", "Dubois", "Ahmed", "Keller", "Varga"];
const TITLES = ["CEO", "CTO", "VP Engineering", "Head of Product", "Engineering Manager", "VP Sales", "Head of Operations", "CFO", "Director of IT", "Staff Engineer", "Founder", "COO"];
const CITIES: [string, string][] = [["San Francisco", "United States"], ["New York", "United States"], ["Austin", "United States"], ["London", "United Kingdom"], ["Berlin", "Germany"], ["Toronto", "Canada"], ["Amsterdam", "Netherlands"], ["Singapore", "Singapore"], ["Lagos", "Nigeria"], ["Sydney", "Australia"], ["Bangalore", "India"], ["Paris", "France"]];
const SOURCES = ["Website", "Referral", "Outbound", "Event", "Partner", "Paid Ads", "Webinar", "Product Signup"];

type Org = {
  name: string; slug: string;
  users: { name: string; email: string; role: "admin" | "manager" | "rep"; color: string }[];
  companies: { name: string; industry: string }[];
  products: { name: string; sku: string; family: string; price: number; recurring: boolean; unit: string }[];
  scale: number;
};

const ORGS: Org[] = [
  {
    name: "Nimbus Labs", slug: "nimbus-labs", scale: 1,
    users: [
      { name: "Avery Chen", email: "avery@nimbuslabs.dev", role: "admin", color: "#4f46e5" },
      { name: "Jordan Patel", email: "jordan@nimbuslabs.dev", role: "manager", color: "#0891b2" },
      { name: "Sam Rivera", email: "sam@nimbuslabs.dev", role: "rep", color: "#c2410c" },
      { name: "Riley Okafor", email: "riley@nimbuslabs.dev", role: "rep", color: "#15803d" },
    ],
    companies: [
      ["Brightwave Analytics", "Software"], ["Ledgerly", "Fintech"], ["Kitepoint Health", "Healthcare"], ["Cartwheel Commerce", "E-commerce"],
      ["Mosaic Learning", "Education"], ["Northbeam Media", "Media"], ["Forgeline Robotics", "Manufacturing"], ["Relay Freight", "Logistics"],
      ["Verdant Grid", "Climate"], ["Halcyon Advisory", "Consulting"], ["Quillstack", "Software"], ["Paysprout", "Fintech"],
      ["Clinicly", "Healthcare"], ["Shopframe", "E-commerce"], ["Tutorbase", "Education"], ["Signal & Ink", "Media"],
      ["Atlas Fabrication", "Manufacturing"], ["Portside Logistics", "Logistics"], ["Solace Energy", "Climate"], ["Pinnacle Partners", "Consulting"],
      ["Datadrift", "Software"], ["Coinharbor", "Fintech"], ["Wellspring Bio", "Healthcare"], ["Basketly", "E-commerce"],
      ["Lumen Academy", "Education"], ["Fernway Studios", "Media"], ["Copperleaf AI", "Software"], ["Tidewater Carbon", "Climate"],
    ].map(([name, industry]) => ({ name, industry })),
    products: [
      { name: "Nimbus Platform - Starter", sku: "PLT-STR", family: "Platform", price: 6000, recurring: true, unit: "year" },
      { name: "Nimbus Platform - Growth", sku: "PLT-GRW", family: "Platform", price: 18000, recurring: true, unit: "year" },
      { name: "Nimbus Platform - Scale", sku: "PLT-SCL", family: "Platform", price: 42000, recurring: true, unit: "year" },
      { name: "Additional Seats (10 pack)", sku: "ADD-SEAT10", family: "Add-on", price: 2400, recurring: true, unit: "pack" },
      { name: "Advanced Analytics Module", sku: "ADD-ANLY", family: "Add-on", price: 7200, recurring: true, unit: "year" },
      { name: "SSO & Audit Logs", sku: "ADD-SSO", family: "Add-on", price: 4800, recurring: true, unit: "year" },
      { name: "Onboarding Package", sku: "SVC-ONB", family: "Services", price: 5000, recurring: false, unit: "each" },
      { name: "Custom Integration (per day)", sku: "SVC-INT", family: "Services", price: 1600, recurring: false, unit: "day" },
      { name: "Premium Support", sku: "SUP-PRM", family: "Support", price: 9000, recurring: true, unit: "year" },
    ],
  },
  {
    name: "Orbit Health", slug: "orbit-health", scale: 0.35,
    users: [
      { name: "Morgan Lee", email: "morgan@orbithealth.io", role: "admin", color: "#be185d" },
      { name: "Casey Kim", email: "casey@orbithealth.io", role: "rep", color: "#7c3aed" },
    ],
    companies: [
      ["Riverside Clinics", "Healthcare"], ["Summit Dental Group", "Healthcare"], ["CarePath Network", "Healthcare"], ["Meridian Pharmacy", "Healthcare"],
      ["Oakview Hospital", "Healthcare"], ["Pulse Diagnostics", "Healthcare"], ["Harbor Physio", "Healthcare"], ["Evergreen Senior Living", "Healthcare"],
    ].map(([name, industry]) => ({ name, industry })),
    products: [
      { name: "Orbit Scheduling", sku: "ORB-SCH", family: "Platform", price: 12000, recurring: true, unit: "year" },
      { name: "Orbit Telehealth", sku: "ORB-TEL", family: "Platform", price: 20000, recurring: true, unit: "year" },
      { name: "Clinic Setup", sku: "ORB-SET", family: "Services", price: 3500, recurring: false, unit: "each" },
      { name: "24/7 Support", sku: "ORB-SUP", family: "Support", price: 6000, recurring: true, unit: "year" },
    ],
  },
];

const STAGES = ["prospecting", "discovery", "meet_present", "proposal", "negotiation"] as const;

async function seedOrg(tx: postgres.TransactionSql, org: Org) {
  const [{ id: orgId }] = await tx`insert into organizations (name, slug) values (${org.name}, ${org.slug}) returning id`;
  const users: string[] = [];
  for (const u of org.users) {
    const [{ id }] = await tx`insert into users (organization_id, full_name, email, role, avatar_color)
      values (${orgId}, ${u.name}, ${u.email}, ${u.role}, ${u.color}) returning id`;
    users.push(id);
  }
  const reps = users;

  // Custom field definitions (JSONB engine).
  const cfs = [
    ["account", "arr", "ARR", "currency", [], "Annual recurring revenue reported by the customer"],
    ["account", "funding_stage", "Funding Stage", "picklist", ["Bootstrapped", "Pre-seed", "Seed", "Series A", "Series B", "Series C+", "Public"], null],
    ["account", "tech_stack", "Tech Stack", "text", [], null],
    ["contact", "persona", "Buyer Persona", "picklist", ["Economic Buyer", "Champion", "Technical Evaluator", "End User", "Blocker"], null],
    ["opportunity", "competitor", "Primary Competitor", "picklist", ["None", "Legacy Suite", "Spreadsheet", "In-house Build", "Other Startup"], null],
    ["opportunity", "security_review", "Security Review Done", "boolean", [], null],
    ["lead", "utm_campaign", "UTM Campaign", "text", [], null],
  ] as const;
  for (const [i, [obj, key, label, type, options, help]] of cfs.entries()) {
    await tx`insert into custom_field_definitions (organization_id, object_type, key, label, data_type, options, help_text, position)
      values (${orgId}, ${obj}, ${key}, ${label}, ${type}, ${tx.json([...options])}, ${help}, ${i})`;
  }

  // Products & price books.
  const [{ id: stdBook }] = await tx`insert into price_books (organization_id, name, description, is_standard)
    values (${orgId}, 'Standard Price Book', 'List prices for all products', true) returning id`;
  const [{ id: startupBook }] = await tx`insert into price_books (organization_id, name, description)
    values (${orgId}, 'Startup Program', '30% off platform tiers for early-stage companies') returning id`;
  const entries: { std: string; startup: string; price: number; product: string; family: string }[] = [];
  for (const p of org.products) {
    const [{ id: pid }] = await tx`insert into products (organization_id, name, sku, family, unit_of_measure, is_recurring, description)
      values (${orgId}, ${p.name}, ${p.sku}, ${p.family}, ${p.unit}, ${p.recurring}, ${`${p.family} offering billed per ${p.unit}.`}) returning id`;
    const [{ id: std }] = await tx`insert into price_book_entries (organization_id, price_book_id, product_id, unit_price)
      values (${orgId}, ${stdBook}, ${pid}, ${p.price}) returning id`;
    const discounted = p.family === "Platform" ? Math.round(p.price * 0.7) : p.price;
    const [{ id: startup }] = await tx`insert into price_book_entries (organization_id, price_book_id, product_id, unit_price)
      values (${orgId}, ${startupBook}, ${pid}, ${discounted}) returning id`;
    entries.push({ std, startup, price: p.price, product: pid, family: p.family });
  }

  // Accounts & contacts.
  const accounts: { id: string; name: string; owner: string; contacts: string[] }[] = [];
  const usedEmails = new Set<string>();
  for (const c of org.companies) {
    const [city, country] = pick(CITIES);
    const owner = pick(reps);
    const employees = pick([8, 15, 30, 55, 120, 240, 600, 1500]);
    const domain = c.name.toLowerCase().replace(/[^a-z0-9]+/g, "") + ".com";
    const type = chance(0.45) ? "customer" : chance(0.15) ? "partner" : "prospect";
    const custom: Record<string, unknown> = {
      funding_stage: pick(["Seed", "Series A", "Series A", "Series B", "Series C+", "Bootstrapped"]),
      tech_stack: pick(["Postgres, Next.js, AWS", "Rails, Heroku", "Python, GCP", "Go, Kubernetes", "Node, Vercel, Supabase"]),
    };
    if (type === "customer") custom.arr = int(5, 400) * 10000;
    const createdAt = daysFromNow(-int(20, 420));
    const [{ id }] = await tx`insert into accounts (organization_id, name, domain, website, industry, type, annual_revenue, employees, phone,
        billing_city, billing_country, owner_id, created_by, custom_fields, created_at, description)
      values (${orgId}, ${c.name}, ${domain}, ${"https://" + domain}, ${c.industry}, ${type}, ${employees * int(60, 220) * 1000}, ${employees},
        ${`+1 (555) ${int(200, 999)}-${int(1000, 9999)}`}, ${city}, ${country}, ${owner}, ${owner}, ${tx.json(custom as postgres.JSONValue)}, ${createdAt},
        ${`${c.name} is a ${c.industry.toLowerCase()} company headquartered in ${city}.`}) returning id`;
    const contacts: string[] = [];
    const nContacts = int(1, 4);
    for (let i = 0; i < nContacts; i++) {
      const first = pick(FIRST), last = pick(LAST);
      let email = `${first}.${last}@${domain}`.toLowerCase();
      if (usedEmails.has(email)) email = `${first}.${last}${i}@${domain}`.toLowerCase();
      usedEmails.add(email);
      const [{ id: cid }] = await tx`insert into contacts (organization_id, account_id, first_name, last_name, email, phone, title,
          lifecycle_stage, mailing_city, mailing_country, owner_id, created_by, custom_fields, created_at, linkedin_url)
        values (${orgId}, ${id}, ${first}, ${last}, ${email}, ${`+1 (555) ${int(200, 999)}-${int(1000, 9999)}`}, ${pick(TITLES)},
          ${type === "customer" ? "customer" : pick(["lead", "mql", "sql", "opportunity"])}, ${city}, ${country}, ${owner}, ${owner},
          ${tx.json({ persona: pick(["Economic Buyer", "Champion", "Technical Evaluator", "End User"]) })}, ${new Date(createdAt.getTime() + int(0, 20) * DAY)},
          ${`https://www.linkedin.com/in/${first}-${last}`.toLowerCase()}) returning id`;
      contacts.push(cid);
    }
    accounts.push({ id, name: c.name, owner, contacts });
  }

  // Opportunities with line items (amount rolls up via trigger).
  const opps: { id: string; account: (typeof accounts)[number]; owner: string; stage: string }[] = [];
  const nOpps = Math.round(55 * org.scale);
  for (let i = 0; i < nOpps; i++) {
    const account = pick(accounts);
    const owner = chance(0.7) ? account.owner : pick(reps);
    const closeOffset = int(-330, 120);
    let stage: string;
    if (closeOffset < -10) stage = chance(0.62) ? "closed_won" : "closed_lost";
    else stage = closeOffset < 20 ? pick(["proposal", "negotiation", "negotiation", "meet_present"]) : pick(STAGES);
    const type = account.contacts.length && chance(0.3) ? "Expansion" : chance(0.15) ? "Renewal" : "New Business";
    const book = chance(0.3) ? startupBook : stdBook;
    const createdAt = daysFromNow(closeOffset - int(25, 120));
    const [{ id }] = await tx`insert into opportunities (organization_id, account_id, primary_contact_id, price_book_id, name, stage, close_date,
        type, lead_source, owner_id, created_by, created_at, next_step, custom_fields)
      values (${orgId}, ${account.id}, ${account.contacts[0] ?? null}, ${book},
        ${`${account.name} - ${type === "New Business" ? pick(["Platform Rollout", "Team Plan", "Pilot", "Annual Subscription"]) : type}`},
        'prospecting', ${isoDate(daysFromNow(closeOffset))}, ${type}, ${pick(SOURCES)}, ${owner}, ${owner}, ${createdAt},
        ${pick(["Send proposal", "Security questionnaire", "Pricing call with CFO", "Technical deep dive", "Legal review", null])},
        ${tx.json({ competitor: pick(["None", "Legacy Suite", "Spreadsheet", "In-house Build", "Other Startup"]), security_review: chance(0.5) })}) returning id`;
    // Line items
    const platform = entries.filter((e) => e.family === "Platform");
    const extras = entries.filter((e) => e.family !== "Platform");
    const items = [pick(platform), ...extras.filter(() => chance(0.35))];
    for (const e of items) {
      const entry = book === stdBook ? e.std : e.startup;
      await tx`insert into opportunity_line_items (organization_id, opportunity_id, product_id, price_book_entry_id, quantity, unit_price, discount_pct)
        select ${orgId}, ${id}, product_id, id, ${e.family === "Services" ? int(1, 5) : int(1, 3)}, unit_price, ${pick([0, 0, 0, 5, 10, 15])}
          from price_book_entries where id = ${entry}`;
    }
    // Set final stage via the admin connection: probability/forecast/closed_at derive from the stage trigger.
    if (stage !== "prospecting") {
      await tx`update opportunities set stage = ${stage}, closed_at = ${stage.startsWith("closed") ? daysFromNow(closeOffset) : null} where id = ${id}`;
    }
    opps.push({ id, account, owner, stage });
  }
  // The seed's stage updates fire the follow-up workflow; keep only follow-ups for open deals.
  await tx`delete from activities where organization_id = ${orgId} and body = 'Created automatically by the stage-change workflow.'
             and opportunity_id in (select id from opportunities where stage in ('closed_won','closed_lost'))`;

  // Leads.
  const nLeads = Math.round(45 * org.scale);
  const leadIds: { id: string; owner: string }[] = [];
  for (let i = 0; i < nLeads; i++) {
    const first = pick(FIRST), last = pick(LAST);
    const company = pick(["Acorn", "Beacon", "Cobalt", "Driftwood", "Ember", "Foxglove", "Granite", "Harbor", "Iris", "Juniper", "Keystone", "Lantern", "Maple", "Nova", "Onyx", "Prairie", "Quartz", "Ridge", "Sable", "Thistle"])
      + " " + pick(["Labs", "Systems", "Health", "Pay", "Works", "Cloud", "Learning", "Logistics", "AI", "Studio"]);
    const [city, country] = pick(CITIES);
    const owner = pick(reps);
    const status = pick(["new", "new", "working", "working", "nurturing", "qualified", "unqualified"]);
    const [{ id }] = await tx`insert into leads (organization_id, first_name, last_name, company, title, email, phone, status, rating, source,
        industry, employees, city, country, owner_id, created_by, created_at, custom_fields, website)
      values (${orgId}, ${first}, ${last}, ${company}, ${pick(TITLES)},
        ${`${first}.${last}${i}@${company.toLowerCase().replace(/[^a-z]+/g, "")}.io`.toLowerCase()}, ${`+1 (555) ${int(200, 999)}-${int(1000, 9999)}`},
        ${status}, ${pick(["hot", "warm", "cold", null])}, ${pick(SOURCES)}, ${pick(["Software", "Fintech", "Healthcare", "E-commerce", "Education", "Climate"])},
        ${pick([5, 12, 40, 90, 200])}, ${city}, ${country}, ${owner}, ${owner}, ${daysFromNow(-int(0, 60))},
        ${tx.json({ utm_campaign: pick(["q4-launch", "devtools-newsletter", "webinar-scaling", "partner-referral", "g2-listing"]) })},
        ${`https://${company.toLowerCase().replace(/[^a-z]+/g, "")}.io`}) returning id`;
    leadIds.push({ id, owner });
  }

  // Campaigns: outreach lists of contacts, plus inbound leads and deals attributed to them.
  const campaignDefs = [
    { name: "Q4 Founder Cold Email", channel: "Cold Email", status: "active", start: -45, end: 15, budget: 1800, cost: 1500, outbound: true },
    { name: "LinkedIn Ops Leaders Push", channel: "LinkedIn", status: "active", start: -30, end: 30, budget: 2500, cost: null, outbound: true },
    { name: "Scaling Teams Webinar", channel: "Webinar", status: "completed", start: -80, end: -60, budget: 4000, cost: 3600, outbound: false },
    { name: "Google Search: CRM for startups", channel: "Paid Ads", status: "active", start: -120, end: null, budget: 9000, cost: 7200, outbound: false },
    { name: "SaaStr Booth", channel: "Event", status: "completed", start: -200, end: -197, budget: 12000, cost: 13500, outbound: false },
    { name: "Partner Referral Program", channel: "Partner", status: "planned", start: 10, end: 100, budget: 3000, cost: null, outbound: false },
  ].slice(0, Math.max(3, Math.round(6 * org.scale)));
  const campaigns: { id: string; outbound: boolean; active: boolean }[] = [];
  for (const c of campaignDefs) {
    const [{ id }] = await tx`insert into campaigns (organization_id, name, channel, status, start_date, end_date, budget, actual_cost, expected_revenue,
        description, owner_id, created_by, created_at)
      values (${orgId}, ${c.name}, ${c.channel}, ${c.status}, ${isoDate(daysFromNow(c.start))}, ${c.end == null ? null : isoDate(daysFromNow(c.end))},
        ${c.budget}, ${c.cost}, ${c.budget * 6}, ${`${c.channel} campaign run by the growth team.`}, ${users[0]}, ${users[0]}, ${daysFromNow(Math.min(c.start, 0) - 5)})
      returning id`;
    campaigns.push({ id, outbound: c.outbound, active: c.status !== "planned" });
  }
  const live = campaigns.filter((c) => c.active);
  // Inbound leads attributed to a campaign (the trigger also makes them members).
  for (const lead of leadIds) {
    if (!chance(0.55)) continue;
    await tx`update leads set campaign_id = ${pick(live).id} where id = ${lead.id}`;
  }
  // Some attributed leads converted into the deals they produced.
  const attributed = await tx<{ id: string; campaign_id: string; created_at: Date }[]>`
    select id, campaign_id, created_at from leads where organization_id = ${orgId} and campaign_id is not null and status in ('qualified', 'working')`;
  const freshOpps = opps.filter((o) => !o.account.contacts.length || chance(0.8));
  for (const l of attributed) {
    if (!chance(0.5) || !freshOpps.length) continue;
    const opp = freshOpps.splice(Math.floor(rand() * freshOpps.length), 1)[0];
    await tx`update opportunities set campaign_id = ${l.campaign_id} where id = ${opp.id}`;
    await tx`update leads set status = 'converted', converted_at = ${l.created_at}::timestamptz + interval '5 days',
               converted_account_id = ${opp.account.id}, converted_opportunity_id = ${opp.id} where id = ${l.id}`;
  }
  // Outbound outreach to contacts.
  const allContacts = accounts.flatMap((a) => a.contacts);
  for (const c of live.filter((x) => x.outbound)) {
    for (const contactId of allContacts.filter(() => chance(0.4))) {
      await tx`insert into campaign_members (organization_id, campaign_id, contact_id, status, created_at)
        values (${orgId}, ${c.id}, ${contactId},
          ${pick(["targeted", "sent", "sent", "sent", "opened", "opened", "replied", "meeting", "unsubscribed", "bounced"])},
          ${daysFromNow(-int(0, 30))})`;
    }
  }

  // Cases.
  const nCases = Math.round(24 * org.scale);
  for (let i = 0; i < nCases; i++) {
    const account = pick(accounts.filter((a) => a.contacts.length));
    const status = pick(["new", "open", "open", "pending", "escalated", "resolved", "closed"]);
    const [{ id }] = await tx`insert into cases (organization_id, account_id, contact_id, subject, description, status, priority, origin, type, owner_id, created_by, created_at)
      values (${orgId}, ${account.id}, ${pick(account.contacts)},
        ${pick(["SSO login loop after IdP change", "Webhook deliveries delayed", "Invoice shows wrong seat count", "Need help configuring roles", "Data export times out", "API rate limit questions", "Onboarding kickoff", "Feature request: Slack alerts", "Dashboard not loading in Safari"])},
        'Customer reported via support channel.', ${status}, ${pick(["low", "medium", "medium", "high", "urgent"])}, ${pick(["Email", "Phone", "Web", "Chat"])},
        ${pick(["Question", "Problem", "Onboarding", "Feature Request"])}, ${pick(reps)}, ${pick(reps)}, ${daysFromNow(-int(0, 90))}) returning id`;
    await tx`insert into activities (organization_id, type, subject, body, status, direction, occurred_at, case_id, account_id, contact_id, owner_id, created_by)
      select ${orgId}, 'email', 'Re: ' || subject, 'Thanks for reaching out, we are looking into this now.', 'completed', 'outbound', created_at + interval '2 hours',
             id, account_id, contact_id, owner_id, owner_id from cases where id = ${id}`;
  }

  // Activities across accounts, contacts and opportunities.
  const subjects = {
    email: ["Intro and next steps", "Proposal attached", "Following up on pricing", "Recap from today's call", "Security docs", "Renewal reminder"],
    call: ["Discovery call", "Pricing discussion", "Technical deep dive", "Check-in call", "Negotiation call", "Left voicemail"],
    event: ["Product demo", "Onsite workshop", "QBR", "Executive alignment", "Implementation kickoff"],
    task: ["Send case study", "Prepare ROI analysis", "Update mutual action plan", "Schedule security review", "Draft order form"],
    note: ["Champion is pushing for Q-end signature", "Budget approved for next fiscal year", "Concerned about migration effort"],
  } as const;
  for (const opp of opps) {
    const n = int(2, 7);
    for (let i = 0; i < n; i++) {
      const type = pick(["email", "email", "call", "call", "event", "note", "task"] as const);
      const past = !(type === "task" || type === "event") || chance(0.7) || opp.stage.startsWith("closed");
      const when = past ? daysFromNow(-int(1, 200)) : daysFromNow(int(1, 21));
      const status = past ? "completed" : "open";
      const ends = type === "event" ? new Date(when.getTime() + 3600000) : null;
      await tx`insert into activities (organization_id, type, subject, body, status, direction, call_outcome, duration_minutes, location, priority,
          occurred_at, ends_at, opportunity_id, account_id, contact_id, owner_id, created_by)
        values (${orgId}, ${type}, ${pick(subjects[type])},
          ${pick(["Walked through the rollout plan and timeline.", "They want to see SSO and audit logs before committing.", "Shared pricing for the Growth tier.", "Agreed on a two-week pilot.", null])},
          ${status}, ${type === "email" || type === "call" ? pick(["outbound", "outbound", "inbound"]) : null},
          ${type === "call" ? pick(["Connected", "Left voicemail", "No answer", "Meeting booked"]) : null},
          ${type === "call" ? int(5, 45) : type === "event" ? 60 : null}, ${type === "event" ? pick(["Zoom", "Google Meet", "Customer HQ"]) : null},
          ${type === "task" ? pick(["low", "normal", "high"]) : null}, ${when}, ${ends}, ${opp.id}, ${opp.account.id}, ${opp.account.contacts[0] ?? null},
          ${opp.owner}, ${opp.owner})`;
    }
  }
  for (const lead of leadIds) {
    if (!chance(0.6)) continue;
    await tx`insert into activities (organization_id, type, subject, status, direction, occurred_at, lead_id, owner_id, created_by)
      values (${orgId}, ${pick(["email", "call"])}, ${pick(["Intro outreach", "Follow-up on signup", "Qualification call"])}, 'completed', 'outbound',
        ${daysFromNow(-int(0, 30))}, ${lead.id}, ${lead.owner}, ${lead.owner})`;
  }

  // Saved list views (shared with the team, plus one personal view).
  const views = [
    ["opportunity", "Closing This Quarter", "shared", null, [{ field: "closeDate", op: "this_quarter" }, { field: "stage", op: "in", value: [...STAGES] }], true],
    ["opportunity", "Big Deals (25k+)", "shared", null, [{ field: "amount", op: "gte", value: 25000 }], false],
    ["lead", "Hot Leads", "shared", null, [{ field: "rating", op: "eq", value: "hot" }, { field: "status", op: "in", value: ["new", "working"] }], true],
    ["account", "Customers", "shared", null, [{ field: "type", op: "eq", value: "customer" }], true],
    ["account", "Series A+ Prospects", "shared", null, [{ field: "type", op: "eq", value: "prospect" }, { field: "cf.funding_stage", op: "in", value: ["Series A", "Series B", "Series C+"] }], false],
    ["case", "Open Escalations", "shared", null, [{ field: "status", op: "eq", value: "escalated" }], true],
    ["campaign", "Running Now", "shared", null, [{ field: "status", op: "eq", value: "active" }], true],
    ["contact", "Champions", "personal", users[0], [{ field: "cf.persona", op: "eq", value: "Champion" }], false],
  ] as const;
  for (const [obj, name, vis, ownerId, filters, pinned] of views) {
    await tx`insert into list_views (organization_id, object_type, name, visibility, owner_id, filters, is_pinned)
      values (${orgId}, ${obj}, ${name}, ${vis}, ${ownerId}, ${tx.json(filters as unknown as postgres.JSONValue)}, ${pinned})`;
  }

  return { orgId, users: users.length, accounts: accounts.length, opps: opps.length, leads: nLeads, cases: nCases };
}

async function main() {
  // FORCE row-level security means only superusers / BYPASSRLS roles can see or write
  // across tenants. Without that, the emptiness check below would wrongly read 0.
  const [{ bypass }] = await sql<{ bypass: boolean }[]>`select rolsuper or rolbypassrls as bypass from pg_roles where rolname = current_user`;
  if (!bypass) throw new Error(`Seeding needs a superuser or BYPASSRLS role; "${new URL(adminDatabaseUrl()).username}" is neither.`);
  if (process.argv.includes("--if-empty")) {
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from organizations`;
    if (n > 0) {
      console.log(`Skipping seed: ${n} organization(s) already exist.`);
      return;
    }
  }
  await sql.begin(async (tx) => {
    await tx`truncate organizations cascade`;
    for (const org of ORGS) {
      const r = await seedOrg(tx, org);
      console.log(`Seeded ${org.name}:`, r);
    }
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
