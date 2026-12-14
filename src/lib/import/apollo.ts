/**
 * Apollo.io -> StarterSuite CRM mapping. Pure functions only: no I/O, so the
 * mapping can be unit tested and reused by the CLI (scripts/import-apollo.ts)
 * or a future in-app import route.
 *
 * Apollo records keep their Apollo id in the custom field `apollo_id`, which is
 * what makes re-running an import update rows instead of duplicating them.
 * Anything without a native column lands in JSONB custom fields prefixed
 * `apollo_`, backed by custom_field_definitions that the importer creates.
 */

// ---------------------------------------------------------------------------
// Apollo shapes (only the fields we read; Apollo returns many more)
// ---------------------------------------------------------------------------
export type ApolloStage = { id: string; name: string; display_name?: string | null; category?: string | null };
export type ApolloDealStage = ApolloStage & { is_won?: boolean | null; is_closed?: boolean | null; probability?: number | null };
export type ApolloUser = { id: string; first_name?: string | null; last_name?: string | null; name?: string | null; email?: string | null; title?: string | null };
export type ApolloLabel = { id: string; name: string; modality?: string | null };
export type ApolloCustomField = { id: string; label?: string | null; name?: string | null; type?: string | null; modality?: string | null };
export type ApolloPhone = { raw_number?: string | null; sanitized_number?: string | null; type?: string | null };

export type ApolloAccount = {
  id: string;
  name?: string | null;
  domain?: string | null;
  website_url?: string | null;
  phone?: string | null;
  sanitized_phone?: string | null;
  industry?: string | null;
  estimated_num_employees?: number | null;
  annual_revenue?: number | null;
  city?: string | null;
  country?: string | null;
  linkedin_url?: string | null;
  organization_id?: string | null;
  account_stage_id?: string | null;
  owner_id?: string | null;
  label_ids?: string[] | null;
  created_at?: string | null;
  typed_custom_fields?: Record<string, unknown> | null;
};

export type ApolloContact = {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  name?: string | null;
  title?: string | null;
  email?: string | null;
  email_status?: string | null;
  phone_numbers?: ApolloPhone[] | null;
  linkedin_url?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  owner_id?: string | null;
  contact_stage_id?: string | null;
  organization_name?: string | null;
  account_id?: string | null;
  account?: { id?: string | null; name?: string | null; domain?: string | null } | null;
  label_ids?: string[] | null;
  email_unsubscribed?: boolean | null;
  created_at?: string | null;
  typed_custom_fields?: Record<string, unknown> | null;
};

export type ApolloDeal = {
  id: string;
  name?: string | null;
  description?: string | null;
  amount?: number | string | null;
  currency?: { iso_code?: string | null } | null;
  closed_date?: string | null;
  actual_close_date?: string | null;
  account_id?: string | null;
  account?: { id?: string | null; name?: string | null; domain?: string | null } | null;
  opportunity_stage_id?: string | null;
  stage_name?: string | null;
  is_closed?: boolean | null;
  is_won?: boolean | null;
  probability?: number | null;
  next_step?: string | null;
  source?: string | null;
  owner_id?: string | null;
  created_at?: string | null;
  opportunity_contact_roles?: { contact_id?: string | null }[] | null;
  typed_custom_fields?: Record<string, unknown> | null;
};

/** Everything one import reads from Apollo. Also the on-disk snapshot format. */
export type ApolloSnapshot = {
  fetchedAt: string;
  accounts: ApolloAccount[];
  contacts: ApolloContact[];
  deals: ApolloDeal[];
  accountStages: ApolloStage[];
  contactStages: ApolloStage[];
  dealStages: ApolloDealStage[];
  users: ApolloUser[];
  labels: ApolloLabel[];
  customFields: ApolloCustomField[];
};

// ---------------------------------------------------------------------------
// CRM-side shapes
// ---------------------------------------------------------------------------
export type CrmObject = "account" | "contact" | "opportunity";
export type FieldDef = { object: CrmObject; key: string; label: string; dataType: "text" | "textarea" | "url" | "date" | "picklist"; options: string[] };
type Custom = Record<string, string>;

export type AccountRow = {
  apolloId: string; name: string; domain: string | null; website: string | null; industry: string | null;
  type: "prospect" | "customer" | "partner" | "churned"; employees: number | null; annualRevenue: number | null;
  phone: string | null; billingCity: string | null; billingCountry: string | null;
  ownerApolloId: string | null; createdAt: string | null; custom: Custom;
};
export type ContactRow = {
  apolloId: string; accountApolloId: string | null; firstName: string | null; lastName: string;
  email: string | null; phone: string | null; mobile: string | null; title: string | null;
  lifecycleStage: "subscriber" | "lead" | "mql" | "sql" | "opportunity" | "customer" | "evangelist";
  mailingCity: string | null; mailingCountry: string | null; linkedinUrl: string | null;
  ownerApolloId: string | null; createdAt: string | null; custom: Custom;
};
export type OpportunityStage = "prospecting" | "discovery" | "meet_present" | "proposal" | "negotiation" | "closed_won" | "closed_lost";
export type OpportunityRow = {
  apolloId: string; accountApolloId: string; primaryContactApolloId: string | null; name: string;
  stage: OpportunityStage; amount: number; probability: number | null; closeDate: string; closedAt: string | null;
  leadSource: string | null; nextStep: string | null; description: string | null;
  ownerApolloId: string | null; createdAt: string | null; custom: Custom;
};
export type UserRow = { apolloId: string; fullName: string; email: string; title: string | null };

export type ImportPlan = {
  users: UserRow[];
  fieldDefs: FieldDef[];
  accounts: AccountRow[];
  contacts: ContactRow[];
  opportunities: OpportunityRow[];
  /** Accounts synthesized from contacts/deals that point at an Apollo account we did not receive. */
  warnings: string[];
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const clean = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s.length ? s : null;
};
const normDomain = (d: unknown): string | null => {
  const s = clean(d);
  if (!s) return null;
  return s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "") || null;
};
const toNumber = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
};
const isoDay = (v: unknown): string | null => {
  const s = clean(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};
const isoTs = (v: unknown): string | null => {
  const s = clean(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const stageLabel = (s: ApolloStage | undefined) => (s ? clean(s.display_name) ?? clean(s.name) : null);

/** Field keys must match ^[a-z][a-z0-9_]{0,62}$ (custom_field_definitions check). */
export function fieldKey(label: string, fallback: string): string {
  const slug = label.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const key = `apollo_${slug || fallback}`.slice(0, 63).replace(/_+$/, "");
  return /^[a-z][a-z0-9_]{0,62}$/.test(key) ? key : `apollo_cf_${fallback.toLowerCase().replace(/[^a-z0-9]/g, "")}`.slice(0, 63);
}

// ---------------------------------------------------------------------------
// Stage mapping
// ---------------------------------------------------------------------------
/** Apollo account stage name -> CRM account type. Apollo's default stages are Cold, Current Client, Active/Dead Opportunity, Do Not Prospect. */
export function accountTypeFor(stageName: string | null): AccountRow["type"] {
  const n = (stageName ?? "").toLowerCase();
  if (/(current|active)?\s*(client|customer)/.test(n) && !/former|churn|lost/.test(n)) return "customer";
  if (/churn|former/.test(n)) return "churned";
  if (/partner/.test(n)) return "partner";
  return "prospect";
}

/** Apollo contact stage name -> CRM lifecycle stage. The exact Apollo stage is kept in apollo_stage. */
export function lifecycleFor(stageName: string | null, accountType: AccountRow["type"] | null): ContactRow["lifecycleStage"] {
  if (accountType === "customer") return "customer";
  const n = (stageName ?? "").toLowerCase();
  if (/interested/.test(n) && !/not/.test(n)) return "sql";
  if (/replied|engaged/.test(n)) return "mql";
  if (/opportunit|meeting/.test(n)) return "opportunity";
  if (/customer|client/.test(n)) return "customer";
  return "lead";
}

/** Apollo deal stage -> CRM opportunity stage, using the won/closed flags first, then the stage name, then probability. */
export function opportunityStageFor(deal: ApolloDeal, stage: ApolloDealStage | undefined): OpportunityStage {
  const won = deal.is_won ?? stage?.is_won ?? false;
  const closed = deal.is_closed ?? stage?.is_closed ?? false;
  if (won) return "closed_won";
  if (closed) return "closed_lost";
  const n = (clean(deal.stage_name) ?? stageLabel(stage) ?? "").toLowerCase();
  if (/negotiat|contract|legal|commit/.test(n)) return "negotiation";
  if (/proposal|quote|pricing/.test(n)) return "proposal";
  if (/demo|present|meeting|evaluat|trial|poc|pilot/.test(n)) return "meet_present";
  if (/discover|qualif|needs/.test(n)) return "discovery";
  const p = toNumber(deal.probability ?? stage?.probability);
  if (p !== null) {
    if (p >= 80) return "negotiation";
    if (p >= 60) return "proposal";
    if (p >= 40) return "meet_present";
    if (p >= 20) return "discovery";
  }
  return "prospecting";
}

// ---------------------------------------------------------------------------
// Plan builder
// ---------------------------------------------------------------------------
export function buildImportPlan(snap: ApolloSnapshot, opts: { fallbackUserEmailDomain: string }): ImportPlan {
  const warnings: string[] = [];
  const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));
  const accountStages = byId(snap.accountStages);
  const contactStages = byId(snap.contactStages);
  const dealStages = byId(snap.dealStages);
  const labels = byId(snap.labels);

  // Fixed custom fields every Apollo tenant gets.
  const defs = new Map<string, FieldDef>();
  const addDef = (d: FieldDef) => {
    const k = `${d.object}:${d.key}`;
    const prev = defs.get(k);
    if (!prev) defs.set(k, { ...d, options: [...new Set(d.options)] });
    else prev.options = [...new Set([...prev.options, ...d.options])];
  };
  const stageNames = (xs: ApolloStage[]) => xs.map(stageLabel).filter((x): x is string => !!x);
  for (const object of ["account", "contact", "opportunity"] as const) {
    addDef({ object, key: "apollo_id", label: "Apollo ID", dataType: "text", options: [] });
  }
  addDef({ object: "account", key: "apollo_lists", label: "Apollo Lists", dataType: "text", options: [] });
  addDef({ object: "contact", key: "apollo_lists", label: "Apollo Lists", dataType: "text", options: [] });
  addDef({ object: "contact", key: "apollo_email_status", label: "Apollo Email Status", dataType: "text", options: [] });
  addDef({ object: "contact", key: "apollo_company", label: "Apollo Company", dataType: "text", options: [] });
  addDef({ object: "contact", key: "apollo_state", label: "State / Region", dataType: "text", options: [] });
  addDef({ object: "contact", key: "apollo_unsubscribed", label: "Email Unsubscribed", dataType: "text", options: [] });
  addDef({ object: "account", key: "apollo_linkedin", label: "LinkedIn", dataType: "url", options: [] });
  addDef({ object: "opportunity", key: "apollo_currency", label: "Apollo Currency", dataType: "text", options: [] });

  // Apollo custom fields -> apollo_<label> text fields.
  const cfKeys = new Map<string, { key: string; label: string }>();
  for (const f of snap.customFields) {
    const label = clean(f.label) ?? clean(f.name) ?? f.id;
    cfKeys.set(f.id, { key: fieldKey(label, f.id), label });
  }
  const mapCustom = (object: CrmObject, typed: Record<string, unknown> | null | undefined, into: Custom) => {
    for (const [id, raw] of Object.entries(typed ?? {})) {
      if (raw === null || raw === undefined || raw === "") continue;
      const value = Array.isArray(raw) ? raw.map((x) => String(x)).join(", ") : typeof raw === "object" ? JSON.stringify(raw) : String(raw);
      if (!value.trim()) continue;
      const known = cfKeys.get(id) ?? { key: fieldKey("", id), label: `Apollo field ${id}` };
      if (known.key in into) continue;
      into[known.key] = value;
      addDef({ object, key: known.key, label: known.label, dataType: value.length > 250 || value.includes("\n") ? "textarea" : "text", options: [] });
    }
  };
  // A field seen once as textarea stays textarea.
  const listNames = (ids: string[] | null | undefined) =>
    (ids ?? []).map((id) => labels.get(id)?.name).filter((x): x is string => !!x).join(", ") || null;

  // Users (record owners).
  const users: UserRow[] = [];
  const seenEmails = new Set<string>();
  for (const u of snap.users) {
    const fullName = clean(u.name) ?? ([clean(u.first_name), clean(u.last_name)].filter(Boolean).join(" ") || "Apollo user");
    let email = clean(u.email)?.toLowerCase() ?? null;
    if (!email || !EMAIL_RE.test(email) || seenEmails.has(email)) email = `apollo-${u.id}@${opts.fallbackUserEmailDomain}`;
    seenEmails.add(email);
    users.push({ apolloId: u.id, fullName, email, title: clean(u.title) });
  }
  const knownUsers = new Set(users.map((u) => u.apolloId));
  const owner = (id: string | null | undefined) => (id && knownUsers.has(id) ? id : null);

  // Accounts.
  const accounts: AccountRow[] = [];
  const accountIndex = new Map<string, AccountRow>();
  const usedDomains = new Set<string>();
  const pushAccount = (a: ApolloAccount) => {
    if (accountIndex.has(a.id)) return accountIndex.get(a.id)!;
    const stage = accountStages.get(a.account_stage_id ?? "");
    const stageName = stageLabel(stage);
    const custom: Custom = { apollo_id: a.id };
    if (stageName) {
      custom.apollo_stage = stageName;
      addDef({ object: "account", key: "apollo_stage", label: "Apollo Stage", dataType: "picklist", options: [...stageNames(snap.accountStages), stageName] });
    }
    const lists = listNames(a.label_ids);
    if (lists) custom.apollo_lists = lists;
    if (clean(a.linkedin_url)) custom.apollo_linkedin = clean(a.linkedin_url)!;
    mapCustom("account", a.typed_custom_fields, custom);
    let domain = normDomain(a.domain);
    if (domain && usedDomains.has(domain)) {
      warnings.push(`Account "${a.name}" shares domain ${domain} with another Apollo account; imported without a domain.`);
      domain = null;
    }
    if (domain) usedDomains.add(domain);
    const row: AccountRow = {
      apolloId: a.id,
      name: clean(a.name) ?? normDomain(a.domain) ?? "Unnamed account",
      domain,
      website: clean(a.website_url) ?? (normDomain(a.domain) ? `https://${normDomain(a.domain)}` : null),
      industry: clean(a.industry),
      type: accountTypeFor(stageName),
      employees: toNumber(a.estimated_num_employees),
      annualRevenue: toNumber(a.annual_revenue),
      phone: clean(a.sanitized_phone) ?? clean(a.phone),
      billingCity: clean(a.city),
      billingCountry: clean(a.country),
      ownerApolloId: owner(a.owner_id),
      createdAt: isoTs(a.created_at),
      custom,
    };
    accounts.push(row);
    accountIndex.set(a.id, row);
    return row;
  };
  snap.accounts.forEach(pushAccount);
  // Contacts and deals can point at accounts outside the snapshot; create them from the nested stub.
  const ensureAccount = (id: string | null | undefined, stub: { name?: string | null; domain?: string | null } | null | undefined) => {
    if (!id) return null;
    if (accountIndex.has(id)) return id;
    pushAccount({ id, name: stub?.name, domain: stub?.domain });
    return id;
  };

  // Contacts.
  const contacts: ContactRow[] = [];
  const usedContactEmails = new Set<string>();
  for (const c of snap.contacts) {
    const accountApolloId = ensureAccount(c.account?.id ?? c.account_id, c.account);
    const account = accountApolloId ? accountIndex.get(accountApolloId)! : null;
    const stageName = stageLabel(contactStages.get(c.contact_stage_id ?? ""));
    const custom: Custom = { apollo_id: c.id };
    if (stageName) {
      custom.apollo_stage = stageName;
      addDef({ object: "contact", key: "apollo_stage", label: "Apollo Stage", dataType: "picklist", options: [...stageNames(snap.contactStages), stageName] });
    }
    const lists = listNames(c.label_ids);
    if (lists) custom.apollo_lists = lists;
    if (clean(c.email_status)) custom.apollo_email_status = clean(c.email_status)!;
    if (clean(c.organization_name)) custom.apollo_company = clean(c.organization_name)!;
    if (clean(c.state)) custom.apollo_state = clean(c.state)!;
    if (c.email_unsubscribed) custom.apollo_unsubscribed = "Yes";
    mapCustom("contact", c.typed_custom_fields, custom);

    let email = clean(c.email)?.toLowerCase() ?? null;
    if (email && (!EMAIL_RE.test(email) || usedContactEmails.has(email))) {
      warnings.push(`Contact ${c.id}: email ${EMAIL_RE.test(email) ? "duplicated" : "invalid"}, imported without email.`);
      email = null;
    }
    if (email) usedContactEmails.add(email);
    const phones = c.phone_numbers ?? [];
    const num = (p: ApolloPhone) => clean(p.sanitized_number) ?? clean(p.raw_number);
    const mobile = phones.find((p) => /mobile/i.test(p.type ?? ""));
    const work = phones.find((p) => p !== mobile);

    const first = clean(c.first_name);
    const last = clean(c.last_name) ?? (first ? null : clean(c.name));
    contacts.push({
      apolloId: c.id,
      accountApolloId,
      firstName: last ? first : null,
      lastName: last ?? first ?? email ?? "Unknown",
      email,
      phone: work ? num(work) : null,
      mobile: mobile ? num(mobile) : null,
      title: clean(c.title),
      lifecycleStage: lifecycleFor(stageName, account?.type ?? null),
      mailingCity: clean(c.city),
      mailingCountry: clean(c.country),
      linkedinUrl: clean(c.linkedin_url),
      ownerApolloId: owner(c.owner_id),
      createdAt: isoTs(c.created_at),
      custom,
    });
  }
  const contactIds = new Set(contacts.map((c) => c.apolloId));

  // Deals.
  const opportunities: OpportunityRow[] = [];
  for (const d of snap.deals) {
    const accountApolloId = ensureAccount(d.account?.id ?? d.account_id, d.account);
    if (!accountApolloId) {
      warnings.push(`Deal "${d.name}" has no account in Apollo; skipped (every CRM opportunity needs an account).`);
      continue;
    }
    const stage = dealStages.get(d.opportunity_stage_id ?? "");
    const crmStage = opportunityStageFor(d, stage);
    const stageName = clean(d.stage_name) ?? stageLabel(stage);
    const custom: Custom = { apollo_id: d.id };
    if (stageName) {
      custom.apollo_stage = stageName;
      addDef({ object: "opportunity", key: "apollo_stage", label: "Apollo Stage", dataType: "picklist", options: [...stageNames(snap.dealStages), stageName] });
    }
    if (clean(d.currency?.iso_code)) custom.apollo_currency = clean(d.currency?.iso_code)!;
    mapCustom("opportunity", d.typed_custom_fields, custom);
    const closedDay = isoDay(d.actual_close_date) ?? isoDay(d.closed_date);
    const created = isoTs(d.created_at);
    const fallbackClose = new Date((created ? Date.parse(created) : Date.now()) + 30 * 86400000).toISOString().slice(0, 10);
    const contactId = (d.opportunity_contact_roles ?? []).map((r) => r.contact_id).find((id): id is string => !!id && contactIds.has(id)) ?? null;
    const closed = crmStage === "closed_won" || crmStage === "closed_lost";
    const amount = toNumber(d.amount);
    opportunities.push({
      apolloId: d.id,
      accountApolloId,
      primaryContactApolloId: contactId,
      name: clean(d.name) ?? `${accountIndex.get(accountApolloId)!.name} deal`,
      stage: crmStage,
      amount: amount !== null && amount >= 0 ? amount : 0,
      probability: (() => {
        const p = toNumber(d.probability);
        return p === null || closed ? null : Math.max(0, Math.min(100, Math.round(p)));
      })(),
      closeDate: closedDay ?? fallbackClose,
      closedAt: closed ? isoTs(d.actual_close_date) ?? (closedDay ? `${closedDay}T00:00:00.000Z` : null) : null,
      leadSource: clean(d.source),
      nextStep: clean(d.next_step),
      description: clean(d.description),
      ownerApolloId: owner(d.owner_id),
      createdAt: created,
      custom,
    });
  }

  return { users, fieldDefs: [...defs.values()], accounts, contacts, opportunities, warnings };
}
