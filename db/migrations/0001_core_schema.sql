-- StarterSuiteCRM core relational schema
-- Every tenant-owned table carries organization_id. Child tables reference their
-- parents through composite (organization_id, id) foreign keys, so a row can never
-- point at a record that belongs to another tenant, even if RLS were disabled.

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type user_role as enum ('admin', 'manager', 'rep');
create type account_type as enum ('prospect', 'customer', 'partner', 'churned');
create type lifecycle_stage as enum ('subscriber', 'lead', 'mql', 'sql', 'opportunity', 'customer', 'evangelist');
create type lead_status as enum ('new', 'working', 'nurturing', 'qualified', 'unqualified', 'converted');
create type lead_rating as enum ('hot', 'warm', 'cold');
create type opportunity_stage as enum ('prospecting', 'discovery', 'meet_present', 'proposal', 'negotiation', 'closed_won', 'closed_lost');
create type forecast_category as enum ('pipeline', 'best_case', 'commit', 'closed', 'omitted');
create type case_status as enum ('new', 'open', 'pending', 'escalated', 'resolved', 'closed');
create type case_priority as enum ('low', 'medium', 'high', 'urgent');
create type activity_type as enum ('email', 'call', 'event', 'task', 'note');
create type activity_status as enum ('open', 'completed', 'cancelled');
create type crm_object as enum ('account', 'contact', 'lead', 'opportunity', 'product', 'price_book', 'case');
create type custom_field_type as enum ('text', 'textarea', 'number', 'currency', 'percent', 'date', 'boolean', 'picklist', 'url', 'email');
create type view_visibility as enum ('personal', 'shared');

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------
create table organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        citext not null unique,
  currency    char(3) not null default 'USD',
  created_at  timestamptz not null default now()
);

create table users (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  full_name       text not null,
  email           citext not null,
  role            user_role not null default 'rep',
  avatar_color    text not null default '#4f46e5',
  created_at      timestamptz not null default now(),
  unique (organization_id, email),
  unique (organization_id, id)
);

-- ---------------------------------------------------------------------------
-- Accounts (companies)
-- ---------------------------------------------------------------------------
create table accounts (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references organizations(id) on delete cascade,
  name              text not null check (length(trim(name)) > 0),
  domain            citext,
  industry          text,
  type              account_type not null default 'prospect',
  annual_revenue    numeric(16,2) check (annual_revenue >= 0),
  employees         integer check (employees >= 0),
  phone             text,
  website           text,
  billing_city      text,
  billing_country   text,
  description       text,
  parent_account_id uuid,
  owner_id          uuid,
  custom_fields     jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  created_by        uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, owner_id) references users(organization_id, id) on delete set null (owner_id),
  foreign key (organization_id, created_by) references users(organization_id, id) on delete set null (created_by),
  foreign key (organization_id, parent_account_id) references accounts(organization_id, id) on delete set null (parent_account_id)
);
create unique index accounts_domain_uniq on accounts (organization_id, domain) where domain is not null;

-- ---------------------------------------------------------------------------
-- Contacts (people)
-- ---------------------------------------------------------------------------
create table contacts (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id) on delete cascade,
  account_id       uuid,
  first_name       text,
  last_name        text not null check (length(trim(last_name)) > 0),
  email            citext check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone            text,
  mobile           text,
  title            text,
  department       text,
  lifecycle_stage  lifecycle_stage not null default 'lead',
  mailing_city     text,
  mailing_country  text,
  linkedin_url     text,
  owner_id         uuid,
  custom_fields    jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  created_by       uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, account_id) references accounts(organization_id, id) on delete set null (account_id),
  foreign key (organization_id, owner_id) references users(organization_id, id) on delete set null (owner_id),
  foreign key (organization_id, created_by) references users(organization_id, id) on delete set null (created_by)
);
create unique index contacts_email_uniq on contacts (organization_id, email) where email is not null;

-- ---------------------------------------------------------------------------
-- Products, Price Books, Price Book Entries
-- ---------------------------------------------------------------------------
create table products (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id) on delete cascade,
  name             text not null,
  sku              citext,
  family           text,
  description      text,
  unit_of_measure  text not null default 'each',
  is_recurring     boolean not null default false,
  is_active        boolean not null default true,
  custom_fields    jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, id)
);
create unique index products_sku_uniq on products (organization_id, sku) where sku is not null;

create table price_books (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id) on delete cascade,
  name             text not null,
  description      text,
  currency         char(3) not null default 'USD',
  is_standard      boolean not null default false,
  is_active        boolean not null default true,
  custom_fields    jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, name)
);
-- At most one standard price book per tenant.
create unique index price_books_one_standard on price_books (organization_id) where is_standard;

create table price_book_entries (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id) on delete cascade,
  price_book_id    uuid not null,
  product_id       uuid not null,
  unit_price       numeric(14,2) not null check (unit_price >= 0),
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, price_book_id, product_id),
  foreign key (organization_id, price_book_id) references price_books(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id) references products(organization_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Opportunities (deals) and Line Items
-- ---------------------------------------------------------------------------
create table opportunities (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references organizations(id) on delete cascade,
  account_id          uuid not null,
  primary_contact_id  uuid,
  price_book_id       uuid,
  name                text not null check (length(trim(name)) > 0),
  stage               opportunity_stage not null default 'prospecting',
  amount              numeric(16,2) not null default 0 check (amount >= 0),
  probability         smallint not null default 10 check (probability between 0 and 100),
  forecast_category   forecast_category not null default 'pipeline',
  close_date          date not null,
  type                text,
  lead_source         text,
  next_step           text,
  description         text,
  closed_at           timestamptz,
  owner_id            uuid,
  custom_fields       jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  created_by          uuid,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, account_id) references accounts(organization_id, id) on delete cascade,
  foreign key (organization_id, primary_contact_id) references contacts(organization_id, id) on delete set null (primary_contact_id),
  foreign key (organization_id, price_book_id) references price_books(organization_id, id) on delete set null (price_book_id),
  foreign key (organization_id, owner_id) references users(organization_id, id) on delete set null (owner_id),
  foreign key (organization_id, created_by) references users(organization_id, id) on delete set null (created_by)
);

create table opportunity_line_items (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references organizations(id) on delete cascade,
  opportunity_id        uuid not null,
  product_id            uuid not null,
  price_book_entry_id   uuid,
  quantity              numeric(12,2) not null default 1 check (quantity > 0),
  unit_price            numeric(14,2) not null check (unit_price >= 0),
  discount_pct          numeric(5,2) not null default 0 check (discount_pct between 0 and 100),
  total_price           numeric(16,2) generated always as (round(quantity * unit_price * (1 - discount_pct / 100), 2)) stored,
  created_at            timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, opportunity_id) references opportunities(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id) references products(organization_id, id) on delete restrict,
  foreign key (organization_id, price_book_entry_id) references price_book_entries(organization_id, id) on delete set null (price_book_entry_id)
);

-- ---------------------------------------------------------------------------
-- Leads
-- ---------------------------------------------------------------------------
create table leads (
  id                        uuid primary key default gen_random_uuid(),
  organization_id           uuid not null references organizations(id) on delete cascade,
  first_name                text,
  last_name                 text not null check (length(trim(last_name)) > 0),
  company                   text not null,
  title                     text,
  email                     citext check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone                     text,
  website                   text,
  industry                  text,
  status                    lead_status not null default 'new',
  rating                    lead_rating,
  source                    text,
  annual_revenue            numeric(16,2),
  employees                 integer,
  city                      text,
  country                   text,
  description               text,
  owner_id                  uuid,
  converted_at              timestamptz,
  converted_account_id      uuid,
  converted_contact_id      uuid,
  converted_opportunity_id  uuid,
  custom_fields             jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  created_by                uuid,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  unique (organization_id, id),
  check ((status = 'converted') = (converted_at is not null)),
  foreign key (organization_id, owner_id) references users(organization_id, id) on delete set null (owner_id),
  foreign key (organization_id, created_by) references users(organization_id, id) on delete set null (created_by),
  foreign key (organization_id, converted_account_id) references accounts(organization_id, id) on delete set null (converted_account_id),
  foreign key (organization_id, converted_contact_id) references contacts(organization_id, id) on delete set null (converted_contact_id),
  foreign key (organization_id, converted_opportunity_id) references opportunities(organization_id, id) on delete set null (converted_opportunity_id)
);

-- ---------------------------------------------------------------------------
-- Cases (tickets)
-- ---------------------------------------------------------------------------
create table cases (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id) on delete cascade,
  case_number      bigint generated always as identity,
  account_id       uuid,
  contact_id       uuid,
  subject          text not null,
  description      text,
  status           case_status not null default 'new',
  priority         case_priority not null default 'medium',
  origin           text,
  type             text,
  closed_at        timestamptz,
  owner_id         uuid,
  custom_fields    jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  created_by       uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, account_id) references accounts(organization_id, id) on delete cascade,
  foreign key (organization_id, contact_id) references contacts(organization_id, id) on delete set null (contact_id),
  foreign key (organization_id, owner_id) references users(organization_id, id) on delete set null (owner_id),
  foreign key (organization_id, created_by) references users(organization_id, id) on delete set null (created_by)
);

-- ---------------------------------------------------------------------------
-- Activities (polymorphic engagement log)
-- An activity may reference any combination of Lead / Contact ("who") and
-- Account / Opportunity / Case ("what"). Real FK columns keep every link
-- enforceable instead of an unchecked (related_type, related_id) pair.
-- ---------------------------------------------------------------------------
create table activities (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references organizations(id) on delete cascade,
  type              activity_type not null,
  subject           text not null,
  body              text,
  status            activity_status not null default 'completed',
  direction         text check (direction in ('inbound', 'outbound')),
  call_outcome      text,
  duration_minutes  integer check (duration_minutes >= 0),
  location          text,
  priority          text check (priority in ('low', 'normal', 'high')),
  occurred_at       timestamptz not null default now(),  -- when it happened, or its start / due time
  ends_at           timestamptz,
  completed_at      timestamptz,
  account_id        uuid,
  contact_id        uuid,
  lead_id           uuid,
  opportunity_id    uuid,
  case_id           uuid,
  owner_id          uuid,
  created_by        uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (organization_id, id),
  check (num_nonnulls(account_id, contact_id, lead_id, opportunity_id, case_id) >= 1),
  check (ends_at is null or ends_at >= occurred_at),
  foreign key (organization_id, account_id) references accounts(organization_id, id) on delete cascade,
  foreign key (organization_id, contact_id) references contacts(organization_id, id) on delete cascade,
  foreign key (organization_id, lead_id) references leads(organization_id, id) on delete cascade,
  foreign key (organization_id, opportunity_id) references opportunities(organization_id, id) on delete cascade,
  foreign key (organization_id, case_id) references cases(organization_id, id) on delete cascade,
  foreign key (organization_id, owner_id) references users(organization_id, id) on delete set null (owner_id),
  foreign key (organization_id, created_by) references users(organization_id, id) on delete set null (created_by)
);

-- ---------------------------------------------------------------------------
-- Metadata: custom field definitions, list views, recently viewed
-- ---------------------------------------------------------------------------
create table custom_field_definitions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id) on delete cascade,
  object_type      crm_object not null,
  key              text not null check (key ~ '^[a-z][a-z0-9_]{0,62}$'),
  label            text not null,
  data_type        custom_field_type not null,
  options          jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  is_required      boolean not null default false,
  help_text        text,
  position         integer not null default 0,
  created_at       timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, object_type, key),
  check (data_type <> 'picklist' or jsonb_array_length(options) > 0)
);

create table list_views (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id) on delete cascade,
  object_type      crm_object not null,
  name             text not null,
  visibility       view_visibility not null default 'personal',
  owner_id         uuid,
  filters          jsonb not null default '[]'::jsonb check (jsonb_typeof(filters) = 'array'),
  filter_logic     text not null default 'and' check (filter_logic in ('and', 'or')),
  columns          jsonb not null default '[]'::jsonb check (jsonb_typeof(columns) = 'array'),
  sort             jsonb not null default '{}'::jsonb,
  is_pinned        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, id),
  check ((visibility = 'personal') = (owner_id is not null)),
  foreign key (organization_id, owner_id) references users(organization_id, id) on delete cascade
);
-- Built-in views (All, My, New This Week, Recently Viewed) are defined in code; this table stores saved ones.

create table recently_viewed (
  organization_id  uuid not null references organizations(id) on delete cascade,
  user_id          uuid not null,
  object_type      crm_object not null,
  record_id        uuid not null,
  viewed_at        timestamptz not null default now(),
  primary key (organization_id, user_id, object_type, record_id),
  foreign key (organization_id, user_id) references users(organization_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Indexes for list views, related lists, timelines and analytics
-- ---------------------------------------------------------------------------
create index accounts_org_name_idx       on accounts (organization_id, name);
create index accounts_org_owner_idx      on accounts (organization_id, owner_id);
create index accounts_org_created_idx    on accounts (organization_id, created_at desc);
create index accounts_custom_gin         on accounts using gin (custom_fields jsonb_path_ops);
create index contacts_org_account_idx    on contacts (organization_id, account_id);
create index contacts_org_name_idx       on contacts (organization_id, last_name, first_name);
create index contacts_org_owner_idx      on contacts (organization_id, owner_id);
create index contacts_custom_gin         on contacts using gin (custom_fields jsonb_path_ops);
create index leads_org_status_idx        on leads (organization_id, status);
create index leads_org_owner_idx         on leads (organization_id, owner_id);
create index leads_custom_gin            on leads using gin (custom_fields jsonb_path_ops);
create index opps_org_account_idx        on opportunities (organization_id, account_id);
create index opps_org_stage_close_idx    on opportunities (organization_id, stage, close_date);
create index opps_org_owner_idx          on opportunities (organization_id, owner_id);
create index opps_custom_gin             on opportunities using gin (custom_fields jsonb_path_ops);
create index oli_org_opp_idx             on opportunity_line_items (organization_id, opportunity_id);
create index oli_org_product_idx         on opportunity_line_items (organization_id, product_id);
create index pbe_org_product_idx         on price_book_entries (organization_id, product_id);
create index cases_org_account_idx       on cases (organization_id, account_id);
create index cases_org_contact_idx       on cases (organization_id, contact_id);
create index cases_org_status_idx        on cases (organization_id, status);
create index acts_org_account_idx        on activities (organization_id, account_id, occurred_at desc);
create index acts_org_contact_idx        on activities (organization_id, contact_id, occurred_at desc);
create index acts_org_lead_idx           on activities (organization_id, lead_id, occurred_at desc);
create index acts_org_opp_idx            on activities (organization_id, opportunity_id, occurred_at desc);
create index acts_org_case_idx           on activities (organization_id, case_id, occurred_at desc);
create index recently_viewed_idx         on recently_viewed (organization_id, user_id, object_type, viewed_at desc);
