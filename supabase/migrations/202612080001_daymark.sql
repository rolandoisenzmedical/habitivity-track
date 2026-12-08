begin;

create schema daymark;
revoke all on schema daymark from public, anon, authenticated;

create table daymark.owner (
  singleton boolean primary key default true check (singleton),
  email text not null check (email = lower(btrim(email)) and position('@' in email) > 1)
);
create table daymark.profile (
  id uuid primary key references auth.users(id) on delete cascade,
  zone text not null
);
create table daymark.habit (
  owner uuid not null references daymark.profile(id) on delete cascade,
  id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 80),
  color text not null check (color in ('sage','blue','peach','lilac','gold')),
  archived date,
  primary key (owner,id)
);
create table daymark.goal (
  owner uuid not null,
  habit uuid not null,
  effective date not null,
  settings jsonb not null,
  primary key (owner,habit,effective),
  foreign key (owner,habit) references daymark.habit(owner,id) on delete cascade
);
create table daymark.log (
  owner uuid not null,
  habit uuid not null,
  day date not null,
  value numeric(12,2) check (value between 0 and 1000000000),
  revision integer not null check (revision > 0),
  primary key (owner,habit,day),
  foreign key (owner,habit) references daymark.habit(owner,id) on delete cascade
);
create table daymark.conflict (
  owner uuid not null,
  id uuid not null,
  habit uuid not null,
  day date not null,
  proposed numeric(12,2),
  previous jsonb not null,
  primary key (owner,id),
  foreign key (owner,habit) references daymark.habit(owner,id) on delete cascade
);
create table daymark.receipt (
  owner uuid not null references daymark.profile(id) on delete cascade,
  id uuid not null,
  response jsonb not null,
  primary key (owner,id)
);

-- The configured email must match a verified Google identity on the current Auth user.
create function daymark.owner_id() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare result uuid := auth.uid();
begin
  if result is null or not exists (
    select 1 from auth.users u
    join auth.identities i on i.user_id = u.id and i.provider = 'google'
    join daymark.owner o on o.email = lower(u.email)
    where u.id = result
      and lower(i.identity_data->>'email') = o.email
      and i.identity_data->>'email_verified' = 'true'
  ) then
    raise exception 'This workspace is restricted to its owner.' using errcode = '42501';
  end if;
  return result;
end;
$$;

alter table daymark.owner enable row level security;
do $$
declare table_name text;
begin
  foreach table_name in array array['profile','habit','goal','log','conflict','receipt'] loop
    execute format('alter table daymark.%I enable row level security', table_name);
    execute format('create policy owner_only on daymark.%I for all to authenticated using (%I = daymark.owner_id()) with check (%I = daymark.owner_id())', table_name,
      case when table_name = 'profile' then 'id' else 'owner' end,
      case when table_name = 'profile' then 'id' else 'owner' end);
  end loop;
end;
$$;
revoke all on all tables in schema daymark from public, anon, authenticated;
revoke all on function daymark.owner_id() from public, anon, authenticated;

create function public.daymark_allow_owner(event jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when event #>> '{user,app_metadata,provider}' = 'google'
    and exists (select 1 from daymark.owner where email = lower(event #>> '{user,email}'))
  then '{}'::jsonb
  else '{"error":{"http_code":403,"message":"This workspace is restricted to its owner."}}'::jsonb end
$$;
revoke all on function public.daymark_allow_owner(jsonb) from public, anon, authenticated;
grant execute on function public.daymark_allow_owner(jsonb) to supabase_auth_admin;

create function public.daymark_snapshot(zone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare account uuid := daymark.owner_id();
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names t where t.name = zone) then
    raise exception 'Invalid tracking time zone.';
  end if;
  insert into daymark.profile values (account,zone) on conflict (id) do nothing;
  return jsonb_build_object(
    'zone', (select p.zone from daymark.profile p where p.id = account),
    'habits', (select coalesce(jsonb_agg((to_jsonb(h) - 'owner') || jsonb_build_object('goals',
      (select jsonb_agg(g.settings order by g.effective) from daymark.goal g where g.owner = account and g.habit = h.id)) order by h.name), '[]')
      from daymark.habit h where h.owner = account),
    'logs', (select coalesce(jsonb_agg(to_jsonb(l) - 'owner'), '[]') from daymark.log l where l.owner = account),
    'conflicts', (select coalesce(jsonb_agg(to_jsonb(c) - 'owner'), '[]') from daymark.conflict c where c.owner = account)
  );
end;
$$;

create function public.daymark_save_habit(draft jsonb) returns void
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
      or coalesce(goal->>'cadence','') not in ('daily','days','weekly')
      or coalesce(length(btrim(goal->>'unit')),0) not between 1 and 24
      or (goal->>'mode' = 'quit' and target <> 0)
      or (goal->>'mode' = 'build' and target <= 0)
      or (goal->>'measure' = 'check' and (goal->>'mode' <> 'build' or target <> trunc(target)
        or target > case when goal->>'cadence' = 'weekly' then 7 else 1 end))
      or jsonb_typeof(goal->'days') is distinct from 'array'
    then raise exception 'Invalid goal.'; end if;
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

create function public.daymark_write_log(change jsonb) returns jsonb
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

create function public.daymark_resolve(conflict_id uuid, keep_proposed boolean, expected integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  account uuid := daymark.owner_id();
  item daymark.conflict;
  revision integer;
  result jsonb;
begin
  select * into item from daymark.conflict c where c.owner = account and c.id = conflict_id for update;
  if not found then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(account::text || item.habit::text, 0));
  select l.revision into revision from daymark.log l where l.owner = account and l.habit = item.habit and l.day = item.day;
  if expected is distinct from coalesce(revision,0) then raise exception 'This entry changed again. Refresh it and review both values.'; end if;
  if keep_proposed then
    result := public.daymark_write_log(jsonb_build_object('id',gen_random_uuid(),'habit',item.habit,'day',item.day,'value',item.proposed,'base',expected));
    if result ? 'conflict' then raise exception 'This date no longer accepts that entry. Keep the current value to dismiss the conflict.'; end if;
  end if;
  delete from daymark.conflict c where c.owner = account and c.id = conflict_id;
end;
$$;

revoke all on function public.daymark_snapshot(text), public.daymark_save_habit(jsonb),
  public.daymark_write_log(jsonb), public.daymark_resolve(uuid,boolean,integer) from public, anon, authenticated;
grant execute on function public.daymark_snapshot(text), public.daymark_save_habit(jsonb),
  public.daymark_write_log(jsonb), public.daymark_resolve(uuid,boolean,integer) to authenticated;
commit;
