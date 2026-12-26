/**
 * Normalizes a lead-capture submission (website form, Zapier, API call) into
 * the lead object's field keys. Accepts camelCase, snake_case and the usual
 * form names, a single "name" field, and UTM parameters for attribution.
 * Pure: no database access, so it is unit-tested directly.
 */
import { LEAD_SOURCES } from "./objects";
export type CaptureInput = Record<string, unknown>;

export type NormalizedLead = {
  values: Record<string, unknown>;   // lead field keys (camelCase, cf.<key> for custom fields)
  campaign: string | null;           // campaign id or name, resolved later
  note: string | null;               // free-text message, logged on the timeline
  honeypot: boolean;                 // true when the hidden spam field was filled in
};

const ALIASES: Record<string, string> = {
  firstname: "firstName", first_name: "firstName", fname: "firstName", given_name: "firstName",
  lastname: "lastName", last_name: "lastName", lname: "lastName", surname: "lastName", family_name: "lastName",
  company: "company", company_name: "company", organization: "company", organisation: "company",
  title: "title", job_title: "title", jobtitle: "title", role: "title",
  email: "email", email_address: "email", work_email: "email",
  phone: "phone", phone_number: "phone", tel: "phone",
  website: "website", url: "website", company_website: "website",
  industry: "industry",
  city: "city", country: "country",
  source: "source", lead_source: "source", leadsource: "source",
  employees: "employees", company_size: "employees",
  description: "description",
};

const UTM_SOURCES: Record<string, string> = {
  google: "Paid Ads", adwords: "Paid Ads", facebook: "Paid Ads", meta: "Paid Ads", linkedin: "Paid Ads", bing: "Paid Ads",
  referral: "Referral", partner: "Partner", webinar: "Webinar", event: "Event",
};

const str = (v: unknown) => (v == null ? "" : String(Array.isArray(v) ? v[0] : v).trim());

export function normalizeCapture(input: CaptureInput): NormalizedLead {
  const values: Record<string, unknown> = {};
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    const s = str(v);
    if (!s) continue;
    if (k.startsWith("cf.")) { values[k] = s; continue; }
    lower[k.toLowerCase().replace(/[\s-]+/g, "_")] = s;
  }

  for (const [k, v] of Object.entries(lower)) {
    const target = ALIASES[k] ?? (Object.values(ALIASES).includes(k) ? k : null);
    if (target && values[target] == null) values[target] = v;
  }
  // camelCase keys from JSON callers (firstName, lastName) arrive lowercased above.

  if (!values.firstName && !values.lastName && lower.name) {
    const parts = lower.name.split(/\s+/);
    values.lastName = parts.length > 1 ? parts.pop() : parts[0];
    if (parts.length && parts.join(" ") !== values.lastName) values.firstName = parts.join(" ");
  }
  if (!values.lastName && values.firstName) {
    values.lastName = values.firstName;
    delete values.firstName;
  }
  if (!values.lastName && typeof values.email === "string") values.lastName = values.email.split("@")[0];

  if (!values.company) {
    const domain = typeof values.email === "string" ? values.email.split("@")[1] ?? "" : "";
    const free = /^(gmail|googlemail|yahoo|hotmail|outlook|live|icloud|me|aol|proton|protonmail)\./i.test(domain);
    values.company = domain && !free ? domain.split(".").slice(0, -1).join(".") || domain : "Not given";
  }

  if (values.source) {
    const known = LEAD_SOURCES.find((o) => o.value.toLowerCase() === String(values.source).toLowerCase());
    values.source = known ? known.value : "Website";
  } else {
    const utm = (lower.utm_source ?? "").toLowerCase();
    values.source = UTM_SOURCES[utm] ?? (lower.utm_medium?.toLowerCase() === "cpc" ? "Paid Ads" : "Website");
  }

  const message = lower.message ?? lower.comments ?? lower.notes ?? null;
  const campaign = lower.campaign ?? lower.campaign_id ?? lower.utm_campaign ?? null;
  const honeypot = Boolean(lower._hp || lower._gotcha || lower.website_url_confirm);

  return { values, campaign, note: message, honeypot };
}
