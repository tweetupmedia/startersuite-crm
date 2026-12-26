/**
 * Object metadata registry. Every screen (list views, filters, record detail,
 * create modal, CSV import, related lists) is generated from these definitions,
 * so adding a field or object is a metadata change rather than new UI code.
 *
 * This module is shared by server and client code: keep it free of server-only imports.
 */
import type { CrmObject } from "@/db/schema";

export type FieldType =
  | "text" | "textarea" | "email" | "phone" | "url"
  | "number" | "currency" | "percent"
  | "date" | "datetime" | "boolean" | "picklist"
  | "reference" | "user";

export type Option = { value: string; label: string; tone?: Tone };
export type Tone = "gray" | "blue" | "green" | "amber" | "red" | "violet" | "teal";

export type FieldDef = {
  key: string;            // camelCase key used by the UI and URLs
  col: string;            // snake_case column (or custom_fields key for custom fields)
  label: string;
  type: FieldType;
  options?: Option[];
  reference?: CrmObject;  // for type "reference"
  required?: boolean;
  readOnly?: boolean;
  group?: string;         // property group on the record page
  hideInList?: boolean;
  hideInForm?: boolean;
  custom?: boolean;       // stored in custom_fields JSONB
  helpText?: string;
};

export type RelatedListDef = {
  key: string;
  title: string;
  object: CrmObject;
  fkCol: string;          // column on the child object pointing at this record
  fkField: string;        // field key of that column (for presetting quick-create and "View all" filters)
  columns: string[];      // field keys to show
};

export type ObjectDef = {
  key: CrmObject;
  slug: string;
  table: string;
  label: string;
  plural: string;
  /** SQL expression (with alias `t`) used as the record's display name. */
  nameSql: string;
  nameFields: string[];
  fields: FieldDef[];
  groups: string[];
  defaultColumns: string[];
  searchCols: string[];
  highlights: string[];
  path?: { field: string; closedValues?: string[] };
  related: RelatedListDef[];
  /** Activity FK column, when the object has a timeline. */
  activityCol?: "account_id" | "contact_id" | "lead_id" | "opportunity_id" | "case_id";
  defaultSort: { field: string; dir: "asc" | "desc" };
};

const opt = (value: string, label: string, tone?: Tone): Option => ({ value, label, tone });

export const OPPORTUNITY_STAGES: Option[] = [
  opt("prospecting", "Prospecting", "gray"),
  opt("discovery", "Discovery", "blue"),
  opt("meet_present", "Meet & Present", "blue"),
  opt("proposal", "Proposal", "violet"),
  opt("negotiation", "Negotiation", "amber"),
  opt("closed_won", "Closed Won", "green"),
  opt("closed_lost", "Closed Lost", "red"),
];

export const LEAD_STATUSES: Option[] = [
  opt("new", "New", "blue"),
  opt("working", "Working", "violet"),
  opt("nurturing", "Nurturing", "amber"),
  opt("qualified", "Qualified", "green"),
  opt("unqualified", "Unqualified", "gray"),
  opt("converted", "Converted", "teal"),
];

export const CASE_STATUSES: Option[] = [
  opt("new", "New", "blue"),
  opt("open", "Open", "violet"),
  opt("pending", "Pending", "amber"),
  opt("escalated", "Escalated", "red"),
  opt("resolved", "Resolved", "green"),
  opt("closed", "Closed", "gray"),
];

const INDUSTRIES = ["Software", "Fintech", "Healthcare", "E-commerce", "Education", "Media", "Manufacturing", "Logistics", "Climate", "Consulting"]
  .map((i) => opt(i, i));
export const LEAD_SOURCES = ["Website", "Referral", "Outbound", "Event", "Partner", "Paid Ads", "Webinar", "Product Signup"].map((s) => opt(s, s));

export const CAMPAIGN_STATUSES: Option[] = [
  opt("planned", "Planned", "gray"),
  opt("active", "Active", "green"),
  opt("paused", "Paused", "amber"),
  opt("completed", "Completed", "blue"),
];

export const CAMPAIGN_CHANNELS: Option[] = ["Cold Email", "LinkedIn", "Content", "Webinar", "Event", "Paid Ads", "Referral", "Partner", "Website"]
  .map((c) => opt(c, c));

export const MEMBER_STATUSES: Option[] = [
  opt("targeted", "Targeted", "gray"),
  opt("sent", "Sent", "blue"),
  opt("opened", "Opened", "violet"),
  opt("replied", "Replied", "green"),
  opt("meeting", "Meeting booked", "teal"),
  opt("unsubscribed", "Unsubscribed", "amber"),
  opt("bounced", "Bounced", "red"),
];

const campaignRef = (group: string): FieldDef => ({
  key: "campaignId", col: "campaign_id", label: "Source Campaign", type: "reference", reference: "campaign", group,
});

const owner: FieldDef = { key: "ownerId", col: "owner_id", label: "Owner", type: "user", group: "System" };
const createdAt: FieldDef = { key: "createdAt", col: "created_at", label: "Created", type: "datetime", readOnly: true, group: "System" };
const updatedAt: FieldDef = { key: "updatedAt", col: "updated_at", label: "Last Modified", type: "datetime", readOnly: true, group: "System", hideInList: false };

const CAMPAIGN: ObjectDef = {
  key: "campaign", slug: "campaigns", table: "campaigns", label: "Campaign", plural: "Campaigns",
  nameSql: "t.name", nameFields: ["name"],
  groups: ["About", "Budget", "Custom Properties", "System"],
  fields: [
    { key: "name", col: "name", label: "Campaign Name", type: "text", required: true, group: "About" },
    { key: "channel", col: "channel", label: "Channel", type: "picklist", group: "About", options: CAMPAIGN_CHANNELS },
    { key: "status", col: "status", label: "Status", type: "picklist", group: "About", options: CAMPAIGN_STATUSES },
    { key: "startDate", col: "start_date", label: "Start Date", type: "date", group: "About" },
    { key: "endDate", col: "end_date", label: "End Date", type: "date", group: "About" },
    { key: "description", col: "description", label: "Description", type: "textarea", group: "About", hideInList: true },
    { key: "budget", col: "budget", label: "Budget", type: "currency", group: "Budget" },
    { key: "actualCost", col: "actual_cost", label: "Actual Cost", type: "currency", group: "Budget", helpText: "What was spent. Cost per lead and return use this, or the budget when it's empty." },
    { key: "expectedRevenue", col: "expected_revenue", label: "Expected Revenue", type: "currency", group: "Budget", hideInList: true },
    owner, createdAt, updatedAt,
  ],
  defaultColumns: ["name", "channel", "status", "startDate", "endDate", "budget", "ownerId"],
  searchCols: ["name"],
  highlights: ["channel", "status", "startDate", "budget"],
  path: { field: "status", closedValues: ["completed"] },
  related: [
    { key: "leads", title: "Leads from this campaign", object: "lead", fkCol: "campaign_id", fkField: "campaignId", columns: ["company", "status"] },
    { key: "opportunities", title: "Opportunities from this campaign", object: "opportunity", fkCol: "campaign_id", fkField: "campaignId", columns: ["stage", "amount"] },
  ],
  defaultSort: { field: "startDate", dir: "desc" },
};

export const OBJECTS: Record<CrmObject, ObjectDef> = {

  account: {
    key: "account", slug: "accounts", table: "accounts", label: "Account", plural: "Accounts",
    nameSql: "t.name", nameFields: ["name"],
    groups: ["About", "Get in Touch", "Custom Properties", "System"],
    fields: [
      { key: "name", col: "name", label: "Account Name", type: "text", required: true, group: "About" },
      { key: "type", col: "type", label: "Type", type: "picklist", group: "About", options: [
        opt("prospect", "Prospect", "blue"), opt("customer", "Customer", "green"), opt("partner", "Partner", "violet"), opt("churned", "Churned", "red")] },
      { key: "industry", col: "industry", label: "Industry", type: "picklist", group: "About", options: INDUSTRIES },
      { key: "annualRevenue", col: "annual_revenue", label: "Annual Revenue", type: "currency", group: "About" },
      { key: "employees", col: "employees", label: "Employees", type: "number", group: "About" },
      { key: "parentAccountId", col: "parent_account_id", label: "Parent Account", type: "reference", reference: "account", group: "About", hideInList: true },
      { key: "description", col: "description", label: "Description", type: "textarea", group: "About", hideInList: true },
      { key: "domain", col: "domain", label: "Domain", type: "text", group: "Get in Touch" },
      { key: "website", col: "website", label: "Website", type: "url", group: "Get in Touch", hideInList: true },
      { key: "phone", col: "phone", label: "Phone", type: "phone", group: "Get in Touch" },
      { key: "billingCity", col: "billing_city", label: "City", type: "text", group: "Get in Touch" },
      { key: "billingCountry", col: "billing_country", label: "Country", type: "text", group: "Get in Touch" },
      owner, createdAt, updatedAt,
    ],
    defaultColumns: ["name", "type", "industry", "annualRevenue", "billingCity", "ownerId", "createdAt"],
    searchCols: ["name", "domain"],
    highlights: ["type", "industry", "annualRevenue", "ownerId"],
    related: [
      { key: "contacts", title: "Contacts", object: "contact", fkCol: "account_id", fkField: "accountId", columns: ["title", "email"] },
      { key: "opportunities", title: "Opportunities", object: "opportunity", fkCol: "account_id", fkField: "accountId", columns: ["stage", "amount", "closeDate"] },
      { key: "cases", title: "Cases", object: "case", fkCol: "account_id", fkField: "accountId", columns: ["status", "priority"] },
    ],
    activityCol: "account_id",
    defaultSort: { field: "name", dir: "asc" },
  },

  contact: {
    key: "contact", slug: "contacts", table: "contacts", label: "Contact", plural: "Contacts",
    nameSql: "concat_ws(' ', t.first_name, t.last_name)", nameFields: ["firstName", "lastName"],
    groups: ["About", "Get in Touch", "Custom Properties", "System"],
    fields: [
      { key: "firstName", col: "first_name", label: "First Name", type: "text", group: "About" },
      { key: "lastName", col: "last_name", label: "Last Name", type: "text", required: true, group: "About" },
      { key: "accountId", col: "account_id", label: "Account", type: "reference", reference: "account", group: "About" },
      { key: "title", col: "title", label: "Title", type: "text", group: "About" },
      { key: "department", col: "department", label: "Department", type: "text", group: "About", hideInList: true },
      { key: "lifecycleStage", col: "lifecycle_stage", label: "Lifecycle Stage", type: "picklist", group: "About", options: [
        opt("subscriber", "Subscriber", "gray"), opt("lead", "Lead", "blue"), opt("mql", "Marketing Qualified", "violet"),
        opt("sql", "Sales Qualified", "violet"), opt("opportunity", "Opportunity", "amber"), opt("customer", "Customer", "green"), opt("evangelist", "Evangelist", "teal")] },
      { key: "email", col: "email", label: "Email", type: "email", group: "Get in Touch" },
      { key: "phone", col: "phone", label: "Phone", type: "phone", group: "Get in Touch" },
      { key: "mobile", col: "mobile", label: "Mobile", type: "phone", group: "Get in Touch", hideInList: true },
      { key: "linkedinUrl", col: "linkedin_url", label: "LinkedIn", type: "url", group: "Get in Touch", hideInList: true },
      { key: "mailingCity", col: "mailing_city", label: "City", type: "text", group: "Get in Touch" },
      { key: "mailingCountry", col: "mailing_country", label: "Country", type: "text", group: "Get in Touch", hideInList: true },
      owner, createdAt, updatedAt,
    ],
    defaultColumns: ["name", "accountId", "title", "email", "phone", "lifecycleStage", "ownerId"],
    searchCols: ["first_name", "last_name", "email"],
    highlights: ["accountId", "title", "email", "phone"],
    related: [
      { key: "opportunities", title: "Opportunities", object: "opportunity", fkCol: "primary_contact_id", fkField: "primaryContactId", columns: ["stage", "amount"] },
      { key: "cases", title: "Cases", object: "case", fkCol: "contact_id", fkField: "contactId", columns: ["status", "priority"] },
    ],
    activityCol: "contact_id",
    defaultSort: { field: "lastName", dir: "asc" },
  },

  lead: {
    key: "lead", slug: "leads", table: "leads", label: "Lead", plural: "Leads",
    nameSql: "concat_ws(' ', t.first_name, t.last_name)", nameFields: ["firstName", "lastName"],
    groups: ["About", "Get in Touch", "Qualification", "Custom Properties", "System"],
    fields: [
      { key: "firstName", col: "first_name", label: "First Name", type: "text", group: "About" },
      { key: "lastName", col: "last_name", label: "Last Name", type: "text", required: true, group: "About" },
      { key: "company", col: "company", label: "Company", type: "text", required: true, group: "About" },
      { key: "title", col: "title", label: "Title", type: "text", group: "About" },
      { key: "industry", col: "industry", label: "Industry", type: "picklist", options: INDUSTRIES, group: "About", hideInList: true },
      { key: "email", col: "email", label: "Email", type: "email", group: "Get in Touch" },
      { key: "phone", col: "phone", label: "Phone", type: "phone", group: "Get in Touch", hideInList: true },
      { key: "website", col: "website", label: "Website", type: "url", group: "Get in Touch", hideInList: true },
      { key: "city", col: "city", label: "City", type: "text", group: "Get in Touch", hideInList: true },
      { key: "country", col: "country", label: "Country", type: "text", group: "Get in Touch", hideInList: true },
      { key: "status", col: "status", label: "Lead Status", type: "picklist", group: "Qualification", options: LEAD_STATUSES },
      { key: "rating", col: "rating", label: "Rating", type: "picklist", group: "Qualification", options: [opt("hot", "Hot", "red"), opt("warm", "Warm", "amber"), opt("cold", "Cold", "blue")] },
      { key: "source", col: "source", label: "Lead Source", type: "picklist", group: "Qualification", options: LEAD_SOURCES },
      campaignRef("Qualification"),
      { key: "annualRevenue", col: "annual_revenue", label: "Annual Revenue", type: "currency", group: "Qualification", hideInList: true },
      { key: "employees", col: "employees", label: "Employees", type: "number", group: "Qualification", hideInList: true },
      { key: "description", col: "description", label: "Description", type: "textarea", group: "Qualification", hideInList: true },
      { key: "convertedAt", col: "converted_at", label: "Converted", type: "datetime", readOnly: true, group: "System", hideInForm: true },
      { key: "convertedAccountId", col: "converted_account_id", label: "Converted Account", type: "reference", reference: "account", readOnly: true, group: "System", hideInForm: true, hideInList: true },
      { key: "convertedContactId", col: "converted_contact_id", label: "Converted Contact", type: "reference", reference: "contact", readOnly: true, group: "System", hideInForm: true, hideInList: true },
      { key: "convertedOpportunityId", col: "converted_opportunity_id", label: "Converted Opportunity", type: "reference", reference: "opportunity", readOnly: true, group: "System", hideInForm: true, hideInList: true },
      owner, createdAt, updatedAt,
    ],
    defaultColumns: ["name", "company", "title", "email", "status", "rating", "source", "ownerId", "createdAt"],
    searchCols: ["first_name", "last_name", "company", "email"],
    highlights: ["company", "status", "rating", "source"],
    path: { field: "status", closedValues: ["converted", "unqualified"] },
    related: [],
    activityCol: "lead_id",
    defaultSort: { field: "createdAt", dir: "desc" },
  },

  opportunity: {
    key: "opportunity", slug: "opportunities", table: "opportunities", label: "Opportunity", plural: "Opportunities",
    nameSql: "t.name", nameFields: ["name"],
    groups: ["About", "Forecast", "Custom Properties", "System"],
    fields: [
      { key: "name", col: "name", label: "Opportunity Name", type: "text", required: true, group: "About" },
      { key: "accountId", col: "account_id", label: "Account", type: "reference", reference: "account", required: true, group: "About" },
      { key: "primaryContactId", col: "primary_contact_id", label: "Primary Contact", type: "reference", reference: "contact", group: "About", hideInList: true },
      { key: "type", col: "type", label: "Type", type: "picklist", group: "About", options: [opt("New Business", "New Business"), opt("Expansion", "Expansion"), opt("Renewal", "Renewal")] },
      { key: "leadSource", col: "lead_source", label: "Lead Source", type: "picklist", group: "About", options: LEAD_SOURCES, hideInList: true },
      { ...campaignRef("About"), hideInList: true },
      { key: "nextStep", col: "next_step", label: "Next Step", type: "text", group: "About", hideInList: true },
      { key: "description", col: "description", label: "Description", type: "textarea", group: "About", hideInList: true },
      { key: "stage", col: "stage", label: "Stage", type: "picklist", group: "Forecast", options: OPPORTUNITY_STAGES },
      { key: "amount", col: "amount", label: "Amount", type: "currency", group: "Forecast", helpText: "Rolls up automatically from Products when line items exist." },
      { key: "probability", col: "probability", label: "Probability", type: "percent", group: "Forecast" },
      { key: "forecastCategory", col: "forecast_category", label: "Forecast Category", type: "picklist", group: "Forecast", options: [
        opt("pipeline", "Pipeline", "gray"), opt("best_case", "Best Case", "blue"), opt("commit", "Commit", "violet"), opt("closed", "Closed", "green"), opt("omitted", "Omitted", "red")] },
      { key: "closeDate", col: "close_date", label: "Close Date", type: "date", required: true, group: "Forecast" },
      { key: "priceBookId", col: "price_book_id", label: "Price Book", type: "reference", reference: "price_book", group: "Forecast", hideInList: true },
      owner, createdAt, updatedAt,
    ],
    defaultColumns: ["name", "accountId", "stage", "amount", "closeDate", "probability", "ownerId"],
    searchCols: ["name"],
    highlights: ["accountId", "amount", "closeDate", "ownerId"],
    path: { field: "stage", closedValues: ["closed_won", "closed_lost"] },
    related: [], // Products (line items) are rendered by a dedicated related list
    activityCol: "opportunity_id",
    defaultSort: { field: "closeDate", dir: "asc" },
  },

  product: {
    key: "product", slug: "products", table: "products", label: "Product", plural: "Products",
    nameSql: "t.name", nameFields: ["name"],
    groups: ["About", "Custom Properties", "System"],
    fields: [
      { key: "name", col: "name", label: "Product Name", type: "text", required: true, group: "About" },
      { key: "sku", col: "sku", label: "SKU", type: "text", group: "About" },
      { key: "family", col: "family", label: "Product Family", type: "picklist", group: "About", options: [
        opt("Platform", "Platform"), opt("Add-on", "Add-on"), opt("Services", "Services"), opt("Support", "Support")] },
      { key: "unitOfMeasure", col: "unit_of_measure", label: "Unit", type: "text", group: "About" },
      { key: "isRecurring", col: "is_recurring", label: "Recurring", type: "boolean", group: "About" },
      { key: "isActive", col: "is_active", label: "Active", type: "boolean", group: "About" },
      { key: "description", col: "description", label: "Description", type: "textarea", group: "About", hideInList: true },
      createdAt, updatedAt,
    ],
    defaultColumns: ["name", "sku", "family", "unitOfMeasure", "isRecurring", "isActive"],
    searchCols: ["name", "sku"],
    highlights: ["sku", "family", "isRecurring", "isActive"],
    related: [],
    defaultSort: { field: "name", dir: "asc" },
  },

  price_book: {
    key: "price_book", slug: "price-books", table: "price_books", label: "Price Book", plural: "Price Books",
    nameSql: "t.name", nameFields: ["name"],
    groups: ["About", "Custom Properties", "System"],
    fields: [
      { key: "name", col: "name", label: "Price Book Name", type: "text", required: true, group: "About" },
      { key: "currency", col: "currency", label: "Currency", type: "text", group: "About" },
      { key: "isStandard", col: "is_standard", label: "Standard", type: "boolean", group: "About" },
      { key: "isActive", col: "is_active", label: "Active", type: "boolean", group: "About" },
      { key: "description", col: "description", label: "Description", type: "textarea", group: "About" },
      createdAt, updatedAt,
    ],
    defaultColumns: ["name", "currency", "isStandard", "isActive", "description"],
    searchCols: ["name"],
    highlights: ["currency", "isStandard", "isActive"],
    related: [
      { key: "opportunities", title: "Opportunities", object: "opportunity", fkCol: "price_book_id", fkField: "priceBookId", columns: ["stage", "amount"] },
    ],
    defaultSort: { field: "name", dir: "asc" },
  },

  case: {
    key: "case", slug: "cases", table: "cases", label: "Case", plural: "Cases",
    nameSql: "t.subject", nameFields: ["subject"],
    groups: ["About", "Custom Properties", "System"],
    fields: [
      { key: "caseNumber", col: "case_number", label: "Case #", type: "number", readOnly: true, group: "About", hideInForm: true },
      { key: "subject", col: "subject", label: "Subject", type: "text", required: true, group: "About" },
      { key: "accountId", col: "account_id", label: "Account", type: "reference", reference: "account", group: "About" },
      { key: "contactId", col: "contact_id", label: "Contact", type: "reference", reference: "contact", group: "About" },
      { key: "status", col: "status", label: "Status", type: "picklist", group: "About", options: CASE_STATUSES },
      { key: "priority", col: "priority", label: "Priority", type: "picklist", group: "About", options: [
        opt("low", "Low", "gray"), opt("medium", "Medium", "blue"), opt("high", "High", "amber"), opt("urgent", "Urgent", "red")] },
      { key: "origin", col: "origin", label: "Origin", type: "picklist", group: "About", options: [opt("Email", "Email"), opt("Phone", "Phone"), opt("Web", "Web"), opt("Chat", "Chat")] },
      { key: "type", col: "type", label: "Type", type: "picklist", group: "About", options: [opt("Question", "Question"), opt("Problem", "Problem"), opt("Onboarding", "Onboarding"), opt("Feature Request", "Feature Request")] },
      { key: "description", col: "description", label: "Description", type: "textarea", group: "About", hideInList: true },
      { key: "closedAt", col: "closed_at", label: "Closed", type: "datetime", readOnly: true, group: "System", hideInForm: true },
      owner, createdAt, updatedAt,
    ],
    defaultColumns: ["caseNumber", "name", "accountId", "contactId", "status", "priority", "ownerId", "createdAt"],
    searchCols: ["subject"],
    highlights: ["caseNumber", "accountId", "priority", "ownerId"],
    path: { field: "status", closedValues: ["resolved", "closed"] },
    related: [],
    activityCol: "case_id",
    defaultSort: { field: "createdAt", dir: "desc" },
  },
  campaign: CAMPAIGN,
};

export const OBJECT_LIST = Object.values(OBJECTS);

export function objectBySlug(slug: string): ObjectDef | undefined {
  return OBJECT_LIST.find((o) => o.slug === slug);
}

/** Synthetic "name" field present on every object (rendered as the record link). */
export function nameField(obj: ObjectDef): FieldDef {
  return { key: "name", col: "__name", label: obj.key === "case" ? "Subject" : `${obj.label} Name`, type: "text", readOnly: true };
}

export type CustomFieldDefRow = {
  key: string; label: string; dataType: string; options: string[]; isRequired: boolean; helpText: string | null;
};

/** Turns tenant custom-field definitions into FieldDefs so they behave like native fields. */
export function customFieldDefs(rows: CustomFieldDefRow[]): FieldDef[] {
  return rows.map((r) => ({
    key: `cf.${r.key}`,
    col: r.key,
    label: r.label,
    type: (r.dataType === "picklist" ? "picklist" : r.dataType) as FieldType,
    options: r.options.map((o) => ({ value: o, label: o })),
    required: r.isRequired,
    group: "Custom Properties",
    custom: true,
    helpText: r.helpText ?? undefined,
  }));
}

/** All fields for an object including the synthetic name and tenant custom fields. */
export function allFields(obj: ObjectDef, custom: FieldDef[] = []): FieldDef[] {
  const base = obj.fields.some((f) => f.key === "name") ? obj.fields : [nameField(obj), ...obj.fields];
  return [...base, ...custom];
}

export function optionLabel(field: FieldDef, value: unknown): string {
  if (value == null || value === "") return "";
  return field.options?.find((o) => o.value === value)?.label ?? String(value);
}

export function optionTone(field: FieldDef, value: unknown): Tone {
  return field.options?.find((o) => o.value === value)?.tone ?? "gray";
}
