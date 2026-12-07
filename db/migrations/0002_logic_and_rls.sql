-- Business logic triggers, custom-field validation, and row-level security.

-- ---------------------------------------------------------------------------
-- Session context helpers. The app sets these with set_config(..., true) at the
-- start of every transaction (see src/db/tenant.ts). Unset => NULL => no rows.
-- ---------------------------------------------------------------------------
create or replace function app_current_org() returns uuid
language sql stable as $$
  select nullif(current_setting('app.current_org_id', true), '')::uuid
$$;

create or replace function app_current_user() returns uuid
language sql stable as $$
  select nullif(current_setting('app.current_user_id', true), '')::uuid
$$;

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['accounts','contacts','leads','opportunities','products','price_books','cases','activities','list_views']
  loop
    execute format('create trigger %I before update on %I for each row execute function touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Custom field (JSONB) validation against custom_field_definitions.
-- Rejects unknown keys and values whose JSON type does not match the field type.
-- ---------------------------------------------------------------------------
create or replace function validate_custom_fields() returns trigger
language plpgsql as $$
declare
  obj crm_object := tg_argv[0]::crm_object;
  k text;
  v jsonb;
  def custom_field_definitions%rowtype;
begin
  if new.custom_fields is null or new.custom_fields = '{}'::jsonb then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.custom_fields is not distinct from old.custom_fields then
    return new;
  end if;

  for k, v in select * from jsonb_each(new.custom_fields) loop
    select * into def from custom_field_definitions d
      where d.organization_id = new.organization_id and d.object_type = obj and d.key = k;
    if not found then
      raise exception 'Unknown custom field "%" for %', k, obj using errcode = '22023';
    end if;
    continue when jsonb_typeof(v) = 'null';
    if def.data_type in ('number','currency','percent') and jsonb_typeof(v) <> 'number' then
      raise exception 'Custom field "%" must be a number', def.label using errcode = '22023';
    elsif def.data_type = 'boolean' and jsonb_typeof(v) <> 'boolean' then
      raise exception 'Custom field "%" must be true or false', def.label using errcode = '22023';
    elsif def.data_type in ('text','textarea','url','email','date','picklist') and jsonb_typeof(v) <> 'string' then
      raise exception 'Custom field "%" must be text', def.label using errcode = '22023';
    elsif def.data_type = 'date' and (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Custom field "%" must be a date (YYYY-MM-DD)', def.label using errcode = '22023';
    elsif def.data_type = 'picklist' and not (def.options ? (v #>> '{}')) then
      raise exception 'Custom field "%" must be one of %', def.label, def.options using errcode = '22023';
    end if;
  end loop;
  return new;
end $$;

create trigger accounts_custom_fields      before insert or update on accounts      for each row execute function validate_custom_fields('account');
create trigger contacts_custom_fields      before insert or update on contacts      for each row execute function validate_custom_fields('contact');
create trigger leads_custom_fields         before insert or update on leads         for each row execute function validate_custom_fields('lead');
create trigger opportunities_custom_fields before insert or update on opportunities for each row execute function validate_custom_fields('opportunity');
create trigger products_custom_fields      before insert or update on products      for each row execute function validate_custom_fields('product');
create trigger price_books_custom_fields   before insert or update on price_books   for each row execute function validate_custom_fields('price_book');
create trigger cases_custom_fields         before insert or update on cases         for each row execute function validate_custom_fields('case');

-- ---------------------------------------------------------------------------
-- Opportunity stage defaults: probability, forecast category, closed_at.
-- ---------------------------------------------------------------------------
create or replace function opportunity_stage_defaults() returns trigger
language plpgsql as $$
declare
  stage_changed boolean := tg_op = 'INSERT' or new.stage is distinct from old.stage;
begin
  if stage_changed then
    -- Only apply the default probability if the caller did not set one explicitly.
    if tg_op = 'INSERT' or new.probability is not distinct from old.probability then
      new.probability := case new.stage
        when 'prospecting' then 10 when 'discovery' then 20 when 'meet_present' then 40
        when 'proposal' then 60 when 'negotiation' then 80
        when 'closed_won' then 100 when 'closed_lost' then 0 end;
    end if;
    if tg_op = 'INSERT' and new.forecast_category <> 'pipeline' and new.stage not in ('closed_won','closed_lost') then
      null; -- keep explicit forecast category on insert
    else
      new.forecast_category := case
        when new.stage = 'closed_won' then 'closed'::forecast_category
        when new.stage = 'closed_lost' then 'omitted'::forecast_category
        when new.stage in ('negotiation') then 'commit'::forecast_category
        when new.stage in ('proposal') then 'best_case'::forecast_category
        else 'pipeline'::forecast_category end;
    end if;
    if new.stage in ('closed_won','closed_lost') then
      new.closed_at := coalesce(new.closed_at, now());
    else
      new.closed_at := null;
    end if;
  end if;

  -- Revenue rollup: when line items exist, amount is always their sum.
  if tg_op = 'UPDATE' and exists (select 1 from opportunity_line_items li where li.organization_id = new.organization_id and li.opportunity_id = new.id) then
    select coalesce(sum(total_price), 0) into new.amount
      from opportunity_line_items li where li.organization_id = new.organization_id and li.opportunity_id = new.id;
  end if;
  return new;
end $$;

create trigger opportunities_stage_defaults
  before insert or update on opportunities
  for each row execute function opportunity_stage_defaults();

-- ---------------------------------------------------------------------------
-- Revenue rollup: Line Items -> Opportunity.amount
-- ---------------------------------------------------------------------------
create or replace function rollup_opportunity_amount() returns trigger
language plpgsql as $$
declare
  r record;
begin
  for r in
    select distinct organization_id, opportunity_id from (
      select new.organization_id, new.opportunity_id where tg_op in ('INSERT','UPDATE')
      union all
      select old.organization_id, old.opportunity_id where tg_op in ('UPDATE','DELETE')
    ) s
  loop
    update opportunities o
       set amount = coalesce((select sum(total_price) from opportunity_line_items li
                               where li.organization_id = r.organization_id and li.opportunity_id = r.opportunity_id), 0)
     where o.organization_id = r.organization_id and o.id = r.opportunity_id;
  end loop;
  return null;
end $$;

create trigger opportunity_line_items_rollup
  after insert or update or delete on opportunity_line_items
  for each row execute function rollup_opportunity_amount();

-- ---------------------------------------------------------------------------
-- Workflow rule: when an Opportunity changes stage, create a follow-up Task.
-- ---------------------------------------------------------------------------
create or replace function opportunity_stage_followup() returns trigger
language plpgsql as $$
begin
  if new.stage is distinct from old.stage and new.stage not in ('closed_lost') then
    insert into activities (organization_id, type, subject, body, status, priority, occurred_at,
                            opportunity_id, account_id, contact_id, owner_id, created_by)
    values (
      new.organization_id, 'task',
      case when new.stage = 'closed_won' then 'Kick off onboarding for ' || new.name
           else 'Follow up: ' || new.name || ' moved to ' || initcap(replace(new.stage::text, '_', ' ')) end,
      'Created automatically by the stage-change workflow.',
      'open', 'normal', now() + interval '2 days',
      new.id, new.account_id, new.primary_contact_id,
      coalesce(new.owner_id, app_current_user()), app_current_user()
    );
  end if;
  return null;
end $$;

create trigger opportunities_stage_followup
  after update of stage on opportunities
  for each row execute function opportunity_stage_followup();

-- Cases: maintain closed_at.
create or replace function case_status_defaults() returns trigger
language plpgsql as $$
begin
  if new.status in ('resolved','closed') then
    new.closed_at := coalesce(new.closed_at, now());
  else
    new.closed_at := null;
  end if;
  return new;
end $$;

create trigger cases_status_defaults before insert or update on cases
  for each row execute function case_status_defaults();

-- Activities: maintain completed_at.
create or replace function activity_status_defaults() returns trigger
language plpgsql as $$
begin
  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, case when new.type in ('task') then now() else new.occurred_at end);
  else
    new.completed_at := null;
  end if;
  return new;
end $$;

create trigger activities_status_defaults before insert or update on activities
  for each row execute function activity_status_defaults();

-- ---------------------------------------------------------------------------
-- Analytics fact view. security_invoker makes the view obey the caller's RLS
-- policies (a plain view would run as its owner and leak across tenants).
-- ---------------------------------------------------------------------------
create view opportunity_facts with (security_invoker = true) as
select
  o.organization_id,
  o.id               as opportunity_id,
  o.name             as opportunity_name,
  o.stage,
  o.forecast_category,
  o.amount,
  o.probability,
  round(o.amount * o.probability / 100.0, 2) as weighted_amount,
  o.close_date,
  o.closed_at,
  o.created_at,
  o.stage = 'closed_won'  as is_won,
  o.stage in ('closed_won','closed_lost') as is_closed,
  a.id               as account_id,
  a.name             as account_name,
  a.industry         as account_industry,
  a.type             as account_type,
  u.id               as owner_id,
  u.full_name        as owner_name
from opportunities o
join accounts a on a.organization_id = o.organization_id and a.id = o.account_id
left join users u on u.organization_id = o.organization_id and u.id = o.owner_id;

-- ---------------------------------------------------------------------------
-- Row-level security: tenant isolation on every tenant-owned table.
-- FORCE makes the policies apply to the table owner too; only superusers and
-- BYPASSRLS roles (used for migrations/seeding) skip them.
-- ---------------------------------------------------------------------------
alter table organizations enable row level security;
alter table organizations force row level security;
create policy tenant_isolation on organizations
  using (id = app_current_org()) with check (id = app_current_org());

do $$
declare t text;
begin
  foreach t in array array[
    'users','accounts','contacts','leads','products','price_books','price_book_entries',
    'opportunities','opportunity_line_items','cases','activities',
    'custom_field_definitions','list_views','recently_viewed']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format(
      'create policy tenant_isolation on %I using (organization_id = app_current_org()) with check (organization_id = app_current_org())', t);
  end loop;
end $$;

-- Personal list views are visible only to their owner; shared views to the whole tenant.
create policy personal_views_owner_only on list_views as restrictive
  using (visibility <> 'personal' or owner_id = app_current_user());

-- ---------------------------------------------------------------------------
-- Sign-in directory. Runs as the function owner so it can look across tenants,
-- but only returns the minimal identity fields needed to start a session.
-- Replace with your identity provider's membership lookup in production.
-- ---------------------------------------------------------------------------
create or replace function auth_directory()
returns table (user_id uuid, full_name text, email citext, role user_role, organization_id uuid, organization_name text)
language sql stable security definer set search_path = public as $$
  select u.id, u.full_name, u.email, u.role, o.id, o.name
    from users u join organizations o on o.id = u.organization_id
   order by o.name, u.full_name
$$;
revoke all on function auth_directory() from public;
