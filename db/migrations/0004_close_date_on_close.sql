-- Closing a deal moves its close date to today. Same function as 0002, plus that rule.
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
      -- The planned close date becomes the real one, so revenue lands in the month
      -- it closed. Imports and edits that set either date themselves keep theirs.
      if tg_op = 'UPDATE' and old.stage not in ('closed_won','closed_lost')
         and new.close_date is not distinct from old.close_date
         and new.closed_at is not distinct from old.closed_at then
        new.close_date := current_date;
      end if;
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
