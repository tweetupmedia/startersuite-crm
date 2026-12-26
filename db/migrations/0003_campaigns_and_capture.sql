-- Marketing: campaigns, campaign members (outreach tracking) and source-campaign
-- attribution on leads and opportunities. Same tenancy rules as the core schema:
-- organization_id on every row, composite FKs, RLS.

-- New values can be added inside a transaction but not used until it commits,
-- so nothing below compares against 'campaign' as an enum literal.
alter type crm_object add value if not exists 'campaign';

create type campaign_status as enum ('planned', 'active', 'paused', 'completed');
create type campaign_member_status as enum ('targeted', 'sent', 'opened', 'replied', 'meeting', 'unsubscribed', 'bounced');

create table campaigns (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references organizations(id) on delete cascade,
  name              text not null check (length(trim(name)) > 0),
  channel           text,
  status            campaign_status not null default 'planned',
  start_date        date,
  end_date          date,
  budget            numeric(16,2) check (budget >= 0),
  actual_cost       numeric(16,2) check (actual_cost >= 0),
  expected_revenue  numeric(16,2) check (expected_revenue >= 0),
  description       text,
  owner_id          uuid,
  custom_fields     jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  created_by        uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (organization_id, id),
  check (end_date is null or start_date is null or end_date >= start_date),
  foreign key (organization_id, owner_id) references users(organization_id, id) on delete set null (owner_id),
  foreign key (organization_id, created_by) references users(organization_id, id) on delete set null (created_by)
);

-- One row per person reached by a campaign. A member is either a lead or a contact.
create table campaign_members (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references organizations(id) on delete cascade,
  campaign_id       uuid not null,
  lead_id           uuid,
  contact_id        uuid,
  status            campaign_member_status not null default 'targeted',
  responded_at      timestamptz,
  last_touch_at     timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (organization_id, id),
  check (num_nonnulls(lead_id, contact_id) = 1),
  foreign key (organization_id, campaign_id) references campaigns(organization_id, id) on delete cascade,
  foreign key (organization_id, lead_id) references leads(organization_id, id) on delete cascade,
  foreign key (organization_id, contact_id) references contacts(organization_id, id) on delete cascade
);
create unique index campaign_members_lead_uniq on campaign_members (organization_id, campaign_id, lead_id) where lead_id is not null;
create unique index campaign_members_contact_uniq on campaign_members (organization_id, campaign_id, contact_id) where contact_id is not null;
create index campaign_members_org_campaign_idx on campaign_members (organization_id, campaign_id, status);

-- Source campaign: which campaign produced this lead or deal.
alter table leads add column campaign_id uuid;
alter table leads add foreign key (organization_id, campaign_id) references campaigns(organization_id, id) on delete set null (campaign_id);
alter table opportunities add column campaign_id uuid;
alter table opportunities add foreign key (organization_id, campaign_id) references campaigns(organization_id, id) on delete set null (campaign_id);
create index leads_org_campaign_idx on leads (organization_id, campaign_id);
create index opps_org_campaign_idx on opportunities (organization_id, campaign_id);
create index leads_org_source_idx on leads (organization_id, source);
create index leads_org_email_idx on leads (organization_id, email);
create index campaigns_custom_gin on campaigns using gin (custom_fields jsonb_path_ops);

create trigger campaigns_touch before update on campaigns for each row execute function touch_updated_at();
create trigger campaign_members_touch before update on campaign_members for each row execute function touch_updated_at();
create trigger campaigns_custom_fields before insert or update on campaigns for each row execute function validate_custom_fields('campaign');

-- Members: stamp the first response and the last touch.
create or replace function campaign_member_defaults() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status in ('replied', 'meeting') then
      new.responded_at := coalesce(new.responded_at, now());
    end if;
    if new.status <> 'targeted' then
      new.last_touch_at := now();
    end if;
  end if;
  return new;
end $$;

create trigger campaign_members_defaults before insert or update on campaign_members
  for each row execute function campaign_member_defaults();

-- A lead with a source campaign is a member of it too, so reach and response
-- numbers include inbound leads, not only outreach lists.
create or replace function lead_campaign_membership() returns trigger
language plpgsql as $$
begin
  if new.campaign_id is not null and (tg_op = 'INSERT' or new.campaign_id is distinct from old.campaign_id) then
    insert into campaign_members (organization_id, campaign_id, lead_id, status)
    values (new.organization_id, new.campaign_id, new.id, 'replied')
    on conflict (organization_id, campaign_id, lead_id) where lead_id is not null do nothing;
  end if;
  return null;
end $$;

create trigger leads_campaign_membership after insert or update of campaign_id on leads
  for each row execute function lead_campaign_membership();

alter table campaigns enable row level security;
alter table campaigns force row level security;
create policy tenant_isolation on campaigns
  using (organization_id = app_current_org()) with check (organization_id = app_current_org());
alter table campaign_members enable row level security;
alter table campaign_members force row level security;
create policy tenant_isolation on campaign_members
  using (organization_id = app_current_org()) with check (organization_id = app_current_org());

-- ---------------------------------------------------------------------------
-- Lead capture (website forms and API). Internal-first: one capture endpoint
-- per deployment, pointed at an organization by slug through an environment
-- variable. This function is the only way the endpoint reaches the tenant:
-- it resolves the slug without granting the app role cross-tenant reads.
-- ---------------------------------------------------------------------------
create or replace function capture_org(p_slug text)
returns table (organization_id uuid, default_owner uuid)
language sql stable security definer set search_path = public as $$
  select o.id,
         (select u.id from users u where u.organization_id = o.id
           order by (u.role = 'admin') desc, u.created_at limit 1)
    from organizations o where o.slug = p_slug::citext
$$;
revoke all on function capture_org(text) from public;
