/**
 * Drizzle table definitions used for typed queries.
 * The SQL files in db/migrations are the source of truth for DDL, constraints,
 * triggers and RLS; keep this file in step when a migration changes a column.
 */
import {
  pgTable, pgEnum, uuid, text, timestamp, numeric, integer, smallint, boolean, jsonb, date, bigint, char, primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const userRole = pgEnum("user_role", ["admin", "manager", "rep"]);
export const accountType = pgEnum("account_type", ["prospect", "customer", "partner", "churned"]);
export const lifecycleStage = pgEnum("lifecycle_stage", ["subscriber", "lead", "mql", "sql", "opportunity", "customer", "evangelist"]);
export const leadStatus = pgEnum("lead_status", ["new", "working", "nurturing", "qualified", "unqualified", "converted"]);
export const leadRating = pgEnum("lead_rating", ["hot", "warm", "cold"]);
export const opportunityStage = pgEnum("opportunity_stage", ["prospecting", "discovery", "meet_present", "proposal", "negotiation", "closed_won", "closed_lost"]);
export const forecastCategory = pgEnum("forecast_category", ["pipeline", "best_case", "commit", "closed", "omitted"]);
export const caseStatus = pgEnum("case_status", ["new", "open", "pending", "escalated", "resolved", "closed"]);
export const casePriority = pgEnum("case_priority", ["low", "medium", "high", "urgent"]);
export const activityType = pgEnum("activity_type", ["email", "call", "event", "task", "note"]);
export const activityStatus = pgEnum("activity_status", ["open", "completed", "cancelled"]);
export const crmObject = pgEnum("crm_object", ["account", "contact", "lead", "opportunity", "product", "price_book", "case", "campaign"]);
export const customFieldType = pgEnum("custom_field_type", ["text", "textarea", "number", "currency", "percent", "date", "boolean", "picklist", "url", "email"]);
export const campaignStatus = pgEnum("campaign_status", ["planned", "active", "paused", "completed"]);
export const campaignMemberStatus = pgEnum("campaign_member_status", ["targeted", "sent", "opened", "replied", "meeting", "unsubscribed", "bounced"]);
export const viewVisibility = pgEnum("view_visibility", ["personal", "shared"]);

export type CustomFields = Record<string, string | number | boolean | null>;

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const money = (name: string) => numeric(name, { precision: 16, scale: 2, mode: "number" });
const tenant = () => uuid("organization_id").notNull();
const custom = () => jsonb("custom_fields").$type<CustomFields>().notNull().default({});

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  currency: char("currency", { length: 3 }).notNull().default("USD"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  role: userRole("role").notNull().default("rep"),
  avatarColor: text("avatar_color").notNull().default("#4f46e5"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const accounts = pgTable("accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  name: text("name").notNull(),
  domain: text("domain"),
  industry: text("industry"),
  type: accountType("type").notNull().default("prospect"),
  annualRevenue: money("annual_revenue"),
  employees: integer("employees"),
  phone: text("phone"),
  website: text("website"),
  billingCity: text("billing_city"),
  billingCountry: text("billing_country"),
  description: text("description"),
  parentAccountId: uuid("parent_account_id"),
  ownerId: uuid("owner_id"),
  customFields: custom(),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const contacts = pgTable("contacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  accountId: uuid("account_id"),
  firstName: text("first_name"),
  lastName: text("last_name").notNull(),
  email: text("email"),
  phone: text("phone"),
  mobile: text("mobile"),
  title: text("title"),
  department: text("department"),
  lifecycleStage: lifecycleStage("lifecycle_stage").notNull().default("lead"),
  mailingCity: text("mailing_city"),
  mailingCountry: text("mailing_country"),
  linkedinUrl: text("linkedin_url"),
  ownerId: uuid("owner_id"),
  customFields: custom(),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const products = pgTable("products", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  name: text("name").notNull(),
  sku: text("sku"),
  family: text("family"),
  description: text("description"),
  unitOfMeasure: text("unit_of_measure").notNull().default("each"),
  isRecurring: boolean("is_recurring").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  customFields: custom(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const priceBooks = pgTable("price_books", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  name: text("name").notNull(),
  description: text("description"),
  currency: char("currency", { length: 3 }).notNull().default("USD"),
  isStandard: boolean("is_standard").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  customFields: custom(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const priceBookEntries = pgTable("price_book_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  priceBookId: uuid("price_book_id").notNull(),
  productId: uuid("product_id").notNull(),
  unitPrice: numeric("unit_price", { precision: 14, scale: 2, mode: "number" }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const opportunities = pgTable("opportunities", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  accountId: uuid("account_id").notNull(),
  primaryContactId: uuid("primary_contact_id"),
  priceBookId: uuid("price_book_id"),
  name: text("name").notNull(),
  stage: opportunityStage("stage").notNull().default("prospecting"),
  amount: money("amount").notNull().default(0),
  probability: smallint("probability").notNull().default(10),
  forecastCategory: forecastCategory("forecast_category").notNull().default("pipeline"),
  closeDate: date("close_date", { mode: "string" }).notNull(),
  type: text("type"),
  leadSource: text("lead_source"),
  nextStep: text("next_step"),
  description: text("description"),
  campaignId: uuid("campaign_id"),
  closedAt: ts("closed_at"),
  ownerId: uuid("owner_id"),
  customFields: custom(),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const opportunityLineItems = pgTable("opportunity_line_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  opportunityId: uuid("opportunity_id").notNull(),
  productId: uuid("product_id").notNull(),
  priceBookEntryId: uuid("price_book_entry_id"),
  quantity: numeric("quantity", { precision: 12, scale: 2, mode: "number" }).notNull().default(1),
  unitPrice: numeric("unit_price", { precision: 14, scale: 2, mode: "number" }).notNull(),
  discountPct: numeric("discount_pct", { precision: 5, scale: 2, mode: "number" }).notNull().default(0),
  totalPrice: money("total_price").generatedAlwaysAs(sql`round(quantity * unit_price * (1 - discount_pct / 100), 2)`),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const leads = pgTable("leads", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  firstName: text("first_name"),
  lastName: text("last_name").notNull(),
  company: text("company").notNull(),
  title: text("title"),
  email: text("email"),
  phone: text("phone"),
  website: text("website"),
  industry: text("industry"),
  status: leadStatus("status").notNull().default("new"),
  rating: leadRating("rating"),
  source: text("source"),
  annualRevenue: money("annual_revenue"),
  employees: integer("employees"),
  city: text("city"),
  country: text("country"),
  description: text("description"),
  ownerId: uuid("owner_id"),
  convertedAt: ts("converted_at"),
  convertedAccountId: uuid("converted_account_id"),
  convertedContactId: uuid("converted_contact_id"),
  convertedOpportunityId: uuid("converted_opportunity_id"),
  campaignId: uuid("campaign_id"),
  customFields: custom(),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const cases = pgTable("cases", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  caseNumber: bigint("case_number", { mode: "number" }).generatedAlwaysAsIdentity(),
  accountId: uuid("account_id"),
  contactId: uuid("contact_id"),
  subject: text("subject").notNull(),
  description: text("description"),
  status: caseStatus("status").notNull().default("new"),
  priority: casePriority("priority").notNull().default("medium"),
  origin: text("origin"),
  type: text("type"),
  closedAt: ts("closed_at"),
  ownerId: uuid("owner_id"),
  customFields: custom(),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const campaigns = pgTable("campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  name: text("name").notNull(),
  channel: text("channel"),
  status: campaignStatus("status").notNull().default("planned"),
  startDate: date("start_date", { mode: "string" }),
  endDate: date("end_date", { mode: "string" }),
  budget: money("budget"),
  actualCost: money("actual_cost"),
  expectedRevenue: money("expected_revenue"),
  description: text("description"),
  ownerId: uuid("owner_id"),
  customFields: custom(),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const campaignMembers = pgTable("campaign_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  campaignId: uuid("campaign_id").notNull(),
  leadId: uuid("lead_id"),
  contactId: uuid("contact_id"),
  status: campaignMemberStatus("status").notNull().default("targeted"),
  respondedAt: ts("responded_at"),
  lastTouchAt: ts("last_touch_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const activities = pgTable("activities", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  type: activityType("type").notNull(),
  subject: text("subject").notNull(),
  body: text("body"),
  status: activityStatus("status").notNull().default("completed"),
  direction: text("direction"),
  callOutcome: text("call_outcome"),
  durationMinutes: integer("duration_minutes"),
  location: text("location"),
  priority: text("priority"),
  occurredAt: ts("occurred_at").notNull().defaultNow(),
  endsAt: ts("ends_at"),
  completedAt: ts("completed_at"),
  accountId: uuid("account_id"),
  contactId: uuid("contact_id"),
  leadId: uuid("lead_id"),
  opportunityId: uuid("opportunity_id"),
  caseId: uuid("case_id"),
  ownerId: uuid("owner_id"),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const customFieldDefinitions = pgTable("custom_field_definitions", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  objectType: crmObject("object_type").notNull(),
  key: text("key").notNull(),
  label: text("label").notNull(),
  dataType: customFieldType("data_type").notNull(),
  options: jsonb("options").$type<string[]>().notNull().default([]),
  isRequired: boolean("is_required").notNull().default(false),
  helpText: text("help_text"),
  position: integer("position").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type FilterOperator =
  | "eq" | "neq" | "contains" | "not_contains" | "starts_with"
  | "gt" | "gte" | "lt" | "lte" | "in" | "is_empty" | "is_not_empty"
  | "is_me" | "within_days" | "this_month" | "this_quarter";

export type ViewFilter = { field: string; op: FilterOperator; value?: string | number | boolean | string[] };
export type ViewSort = { field?: string; dir?: "asc" | "desc" };

export const listViews = pgTable("list_views", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenant(),
  objectType: crmObject("object_type").notNull(),
  name: text("name").notNull(),
  visibility: viewVisibility("visibility").notNull().default("personal"),
  ownerId: uuid("owner_id"),
  filters: jsonb("filters").$type<ViewFilter[]>().notNull().default([]),
  filterLogic: text("filter_logic").$type<"and" | "or">().notNull().default("and"),
  columns: jsonb("columns").$type<string[]>().notNull().default([]),
  sort: jsonb("sort").$type<ViewSort>().notNull().default({}),
  isPinned: boolean("is_pinned").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const recentlyViewed = pgTable("recently_viewed", {
  organizationId: tenant(),
  userId: uuid("user_id").notNull(),
  objectType: crmObject("object_type").notNull(),
  recordId: uuid("record_id").notNull(),
  viewedAt: ts("viewed_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.userId, t.objectType, t.recordId] })]);

export type CrmObject = (typeof crmObject.enumValues)[number];
