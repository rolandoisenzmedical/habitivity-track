begin;
create or replace function public.daymark_save_habit(draft jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  account uuid := daymark.owner_id();
  clock date;
  habit_id uuid := (draft->>'id')::uuid;
  archive_day date := (draft->>'archived')::date;
  old_habit daymark.habit;
  active jsonb;
  goal jsonb;
  start_day date;
  target numeric;
  boundary date;
  goal_count integer := 0;
  future_count integer := 0;
begin
  select timezone(p.zone, now())::date into strict clock from daymark.profile p where p.id = account;
  perform pg_advisory_xact_lock(hashtextextended(account::text || habit_id::text, 0));
  select * into old_habit from daymark.habit h where h.owner = account and h.id = habit_id;
  if old_habit.archived is not null then raise exception 'This habit is archived.'; end if;
  select g.settings into active from daymark.goal g where g.owner = account and g.habit = habit_id
    order by (g.effective <= clock) desc,
    case when g.effective <= clock then g.effective end desc, g.effective asc limit 1;
  if archive_day is not null and (active is null or archive_day <> case when active->>'cadence' = 'weekly'
    then date_trunc('week', clock::timestamp)::date + 7 else clock + 1 end) then
    raise exception 'Invalid archive date.';
  end if;
  if jsonb_typeof(draft->'goals') is distinct from 'array' then raise exception 'Habit requires a goal.'; end if;
  if old_habit.id is null and jsonb_array_length(draft->'goals') <> 1 then raise exception 'Start with one goal.'; end if;
  if exists (select 1 from daymark.goal g where g.owner = account and g.habit = habit_id and g.effective <= clock
    and not (draft->'goals') @> jsonb_build_array(g.settings)) then raise exception 'Past goals cannot be changed.'; end if;
  insert into daymark.habit values (account,habit_id,draft->>'name',draft->>'color',archive_day)
  on conflict (owner,id) do update set name = excluded.name, color = excluded.color, archived = excluded.archived;
  for goal in select value from jsonb_array_elements(draft->'goals') loop
    goal_count := goal_count + 1;
    start_day := (goal->>'effective')::date;
    target := (goal->>'target')::numeric;
    if start_day is null or target is null or target < 0 or target > 1000000000 or target <> round(target,2)
      or coalesce(goal->>'mode','') not in ('build','limit','quit')
      or coalesce(goal->>'measure','') not in ('check','count','duration','custom')
      or coalesce(goal->>'cadence','') not in ('daily','days','weekly','once')
      or coalesce(length(btrim(goal->>'unit')),0) not between 1 and 24
      or (goal->>'mode' = 'quit' and target <> 0)
      or (goal->>'mode' = 'build' and target <= 0)
      or (goal->>'measure' = 'check' and (goal->>'mode' <> 'build' or target <> trunc(target)
        or target > case when goal->>'cadence' = 'weekly' then 7 else 1 end))
      or jsonb_typeof(goal->'days') is distinct from 'array'
    then raise exception 'Invalid goal.'; end if;
    if goal->>'cadence' = 'once' and (
      coalesce(goal->>'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or (goal->>'date')::date < start_day
    ) then raise exception 'Choose one scheduled date on or after the goal begins.'; end if;
    if goal->>'cadence' = 'days' and (jsonb_array_length(goal->'days') not between 1 and 7 or exists (
      select 1 from jsonb_array_elements(goal->'days') d where d::text not in ('0','1','2','3','4','5','6')
    )) then raise exception 'Select valid weekdays.'; end if;
    if old_habit.id is not null and not exists (
      select 1 from daymark.goal g where g.owner = account and g.habit = habit_id and g.effective = start_day and g.settings = goal
    ) then
      boundary := case when active->>'cadence' = 'weekly' or goal->>'cadence' = 'weekly'
        then date_trunc('week', clock::timestamp)::date + 7 else clock + 1 end;
      if active is null or start_day <> (case when (active->>'effective')::date > clock then (active->>'effective')::date else boundary end)
      then raise exception 'The goal must start at its next boundary.'; end if;
    end if;
    if start_day > clock then
      future_count := future_count + 1;
      if future_count > 1 then raise exception 'Only one future goal is allowed.'; end if;
    end if;
    insert into daymark.goal values (account,habit_id,start_day,goal)
      on conflict (owner,habit,effective) do update set settings = excluded.settings;
  end loop;
  if goal_count = 0 then raise exception 'Habit requires a goal.'; end if;
  delete from daymark.goal g where g.owner = account and g.habit = habit_id and g.effective > clock
    and not exists (select 1 from jsonb_array_elements(draft->'goals') v where (v->>'effective')::date = g.effective);
end;
$$;

create or replace function public.daymark_write_log(change jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  account uuid := daymark.owner_id();
  op uuid := (change->>'id')::uuid;
  habit_id uuid := (change->>'habit')::uuid;
  log_day date := (change->>'day')::date;
  amount numeric := (change->>'value')::numeric;
  base integer := (change->>'base')::integer;
  clock date;
  goal jsonb;
  previous daymark.log;
  result jsonb;
begin
  if op is null or habit_id is null or log_day is null or base is null or base < 0
    or not change ? 'value' or amount < 0 or amount > 1000000000 or amount <> round(amount,2)
  then raise exception 'Invalid check-in.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(account::text || op::text, 1));
  select r.response into result from daymark.receipt r where r.owner = account and r.id = op;
  if found then return result; end if;
  perform pg_advisory_xact_lock(hashtextextended(account::text || habit_id::text, 0));
  select timezone(p.zone, now())::date into strict clock from daymark.profile p where p.id = account;
  select g.settings into goal from daymark.goal g join daymark.habit h on h.id = g.habit and h.owner = g.owner
    where g.owner = account and g.habit = habit_id and g.effective <= log_day and (h.archived is null or log_day < h.archived)
    order by g.effective desc limit 1;
  select * into previous from daymark.log l where l.owner = account and l.habit = habit_id and l.day = log_day;
  if goal is null or log_day > clock
    or (goal->>'cadence' = 'once' and (goal->>'date')::date is distinct from log_day)
    or (goal->>'cadence' = 'days' and not (goal->'days') @> to_jsonb(extract(isodow from log_day)::int - 1))
    or (goal->>'measure' = 'check' and amount not in (0,1)) then
    -- Preserve offline input made against a schedule that changed on another device.
    if not exists (select 1 from daymark.habit h where h.owner = account and h.id = habit_id) then
      raise exception 'Habit is unavailable.';
    end if;
    insert into daymark.conflict values (account,op,habit_id,log_day,amount,
      jsonb_build_object('habit',habit_id,'day',log_day,'value',previous.value,'revision',coalesce(previous.revision,0)))
      returning jsonb_build_object('conflict',to_jsonb(conflict) - 'owner') into result;
  elsif base <> coalesce(previous.revision,0) and previous.value is distinct from amount then
    insert into daymark.conflict values (account,op,habit_id,log_day,amount,to_jsonb(previous) - 'owner')
      returning jsonb_build_object('conflict',to_jsonb(conflict) - 'owner') into result;
  elsif base <> coalesce(previous.revision,0) then
    result := jsonb_build_object('log',to_jsonb(previous) - 'owner');
  else
    insert into daymark.log values (account,habit_id,log_day,amount,base + 1)
      on conflict (owner,habit,day) do update set value = excluded.value, revision = excluded.revision
      returning jsonb_build_object('log',to_jsonb(log) - 'owner') into result;
  end if;
  insert into daymark.receipt values (account,op,result);
  return result;
end;
$$;
commit;
