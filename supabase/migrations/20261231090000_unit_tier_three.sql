-- Unit Tier III, the defensive tier (docs/kingdom.md, "Tiers"): Tier II's Attack and
-- much more Defense. Each unit's opens at its own building and Ruler levels in the
-- economy sheet (rules.units.<unit>.tier3; the matching *_economy_rules.sql comes
-- right after this file). Its troop id is the unit's id with '-3' ('pikeman-3').
--
-- Like Tier II it's free: private.promote_troops moves the player's units at home to
-- the highest tier that is open. Tier III is never worse than Tier II (the rules
-- generator checks), so a promotion never takes anything away.
--
-- An app from before this doesn't know '-3' and would show those units as gone. So the
-- app says which tiers it can show when it loads the kingdom (get_kingdom's
-- p_top_tier, 2 when it says nothing), and only players whose app knows Tier III are
-- promoted to it. The others keep Tier II until they update.

set lock_timeout = '3s';

alter table public.player_economy add column top_tier int not null default 2 check (top_tier in (2, 3));
comment on column public.player_economy.top_tier is
  'The highest unit tier the player''s app can show, from get_kingdom. Units are promoted no further than this.';

comment on column public.player_garrison.unit is
  'A troop id: the unit''s id for Tier I, with -2 or -3 after it for Tiers II and III (private.troop).';

-- ---------------------------------------------------------------------------
-- Troops
-- ---------------------------------------------------------------------------

-- As in 20261219090000_unit_tiers.sql, with Tier III.
create or replace function private.troop(p_troop text)
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when r.units ? p_troop then (r.units -> p_troop) - 'tier2' - 'tier3' || '{"tier": 1}'::jsonb
    when p_troop ~ '-[23]$' and r.units ? left(p_troop, -2)
      then (r.units -> left(p_troop, -2)) - 'tier2' - 'tier3'
        || (r.units -> left(p_troop, -2) -> ('tier' || right(p_troop, 1)))
        || jsonb_build_object('tier', right(p_troop, 1)::int)
  end
  from (select private.economy_rules() -> 'units' as units) r
$$;

comment on function private.troop(text) is
  'The rules of a troop: a unit id for Tier I, the unit id with -2 or -3 for Tiers II and III. Null when unknown.';

-- As in 20261219090000_unit_tiers.sql, with Tier III.
create or replace function private.recruit(p_user uuid, p_unit text, p_count int, p_request_id uuid, p_at timestamptz, p_tier int default 1)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_troop text := case when p_tier > 1 then p_unit || '-' || p_tier else p_unit end;
  v_def jsonb := private.troop(v_troop);
  v_locked jsonb;
  v public.player_economy;
  v_prior jsonb;
  t record;
  v_pool jsonb;
  v_last int;
  v_from_last int;
  v_cost jsonb;
  v_missing jsonb;
  v_garrison int;
  v_result jsonb;
begin
  if p_request_id is null then
    raise exception 'request id is required' using errcode = '22023';
  end if;
  if v_def is null or not p_unit = any ((private.kingdom_settings()).recruitable_units) then
    raise exception 'unknown unit %', p_unit using errcode = '22023';
  end if;
  if p_tier is null or p_tier not in (1, 2, 3) then
    raise exception 'unknown tier %', p_tier using errcode = '22023';
  end if;
  if p_count is null or p_count < 1 or p_count > (private.kingdom_settings()).max_recruit_per_request then
    raise exception 'count must be between 1 and %', (private.kingdom_settings()).max_recruit_per_request
      using errcode = '22023';
  end if;

  v := private.ensure_economy(p_user);
  select a.result into v_prior from public.kingdom_actions a where a.user_id = p_user and a.request_id = p_request_id;
  if found then
    return v_prior || jsonb_build_object('duplicate', true);
  end if;

  perform private.settle_keep_tax(p_user, p_at);
  select * into v from public.player_economy where user_id = p_user;

  v_locked := private.troop_locked(p_user, v_def);
  if v_locked is not null then
    return v_locked || jsonb_build_object('unit', p_unit, 'tier', p_tier);
  end if;

  select * into t from private.kingdom_today(p_user, p_at);
  v_pool := private.recruit_pool(p_user, p_unit, t.week);
  if p_count > (v_pool ->> 'available')::int then
    return jsonb_build_object('ok', false, 'reason', 'not_enough_recruits', 'unit', p_unit,
      'available', (v_pool ->> 'available')::int);
  end if;

  select jsonb_object_agg(r.key, (v_def -> 'cost' ->> r.key)::numeric * p_count) into v_cost
  from jsonb_each(v_def -> 'cost') r;
  v_missing := private.missing(v, v_cost);
  if v_missing is not null then
    return jsonb_build_object('ok', false, 'reason', 'not_enough', 'unit', p_unit, 'count', p_count,
      'missing', v_missing);
  end if;

  perform private.credit(p_user, 'recruit', p_request_id::text,
    -(v_cost ->> 'gold')::numeric, -(v_cost ->> 'wood')::numeric, -(v_cost ->> 'stone')::numeric,
    -(v_cost ->> 'crystal')::numeric, -(v_cost ->> 'gems')::numeric, 0,
    jsonb_build_object('unit', p_unit, 'tier', p_tier, 'count', p_count));

  insert into public.player_garrison as g (user_id, unit, count, updated_at)
  values (p_user, v_troop, p_count, p_at)
  on conflict (user_id, unit) do update set count = g.count + excluded.count, updated_at = excluded.updated_at
  returning g.count into v_garrison;

  v_last := (v_pool ->> 'lastWeek')::int;
  v_from_last := least(p_count, v_last);
  v_result := jsonb_build_object('ok', true, 'duplicate', false, 'unit', p_unit, 'tier', p_tier, 'count', p_count,
    'cost', v_cost, 'garrison', v_garrison);

  insert into public.kingdom_actions (user_id, request_id, kind, game_day, unit, count, batches, result, created_at)
  values (p_user, p_request_id, 'recruit', t.today, p_unit, p_count,
    (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb)
     from (values ((t.week - 7)::text, v_from_last), (t.week::text, p_count - v_from_last)) as b (k, n)
     where n > 0),
    v_result, p_at);

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Promoting
-- ---------------------------------------------------------------------------

-- Moves the player's units at home to the highest tier of theirs that is open and that
-- their app can show, free. Returns {unit: how many were promoted}, {} when none were.
create or replace function private.promote_troops(p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_top int := coalesce((select e.top_tier from public.player_economy e where e.user_id = p_user), 2);
  g record;
  v_tier int;
  v_count int;
  v_done jsonb := '{}'::jsonb;
begin
  -- Each unit with something below the top tier at home.
  for g in
    select u.unit
    from unnest((private.kingdom_settings()).recruitable_units) as u (unit)
    where exists (
      select 1 from public.player_garrison pg
      where pg.user_id = p_user and pg.count > 0
        and (pg.unit = u.unit or (v_top > 2 and pg.unit = u.unit || '-2')))
    order by u.unit
  loop
    select max(n) into v_tier
    from generate_series(2, v_top) as n
    where private.troop(g.unit || '-' || n) is not null
      and private.troop_locked(p_user, private.troop(g.unit || '-' || n)) is null;
    continue when v_tier is null;

    with moved as (
      delete from public.player_garrison pg
      where pg.user_id = p_user and pg.count > 0
        and (pg.unit = g.unit or (v_tier > 2 and pg.unit = g.unit || '-2'))
      returning pg.count
    )
    select sum(m.count)::int into v_count from moved m;
    continue when v_count is null;

    insert into public.player_garrison as x (user_id, unit, count, updated_at)
    values (p_user, g.unit || '-' || v_tier, v_count, p_at)
    on conflict (user_id, unit) do update set count = x.count + excluded.count, updated_at = excluded.updated_at;
    v_done := v_done || jsonb_build_object(g.unit, v_count);
  end loop;
  return v_done;
end;
$$;

comment on function private.promote_troops(uuid, timestamptz) is
  'Moves units at home to the highest open tier the player''s app can show, free. Returns {unit: count}.';
comment on function private.settle_marches(uuid, timestamptz) is
  'Fights every march that has reached its camp by p_at, brings home every army whose return time has passed, and promotes units at home whose next tier is open.';

-- ---------------------------------------------------------------------------
-- Weekend bosses: a unit counts as the one a boss is weak to at every tier
-- ---------------------------------------------------------------------------

-- As in 20261226090000_weekend_bosses.sql, with the unit read from the troop's rules.
create or replace function private.boss_power(p_user uuid, p_weak_to text)
returns numeric
language sql
stable
set search_path = ''
as $$
  select s.ruler_base + s.ruler_per_level * coalesce((
      select private.ruler_level(e.ruler_xp) from public.player_economy e where e.user_id = p_user), 1)
    + coalesce((
      select sum(g.count * (t.t ->> 'attack')::numeric
        * case when t.t ->> 'id' = p_weak_to then 1 + s.weak_bonus else 1 end)
      from public.player_garrison g cross join lateral (select private.troop(g.unit) as t) t
      where g.user_id = p_user and t.t is not null), 0)
  from private.boss_settings() s
$$;

-- ---------------------------------------------------------------------------
-- The app says which tiers it can show
-- ---------------------------------------------------------------------------

-- The signature changes, so the old function goes: an app that doesn't send p_top_tier
-- calls this one and stays at Tier II.
drop function public.get_kingdom(text);
create function public.get_kingdom(p_time_zone text default null, p_top_tier int default 2)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_tz_ok boolean;
  v_tax jsonb;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  v_tz_ok := private.set_time_zone(v_user, p_time_zone, now());
  -- New: what this app can show. It only ever goes up.
  update public.player_economy e set top_tier = least(p_top_tier, 3)
  where e.user_id = v_user and e.top_tier < least(p_top_tier, 3);
  perform private.settle_surge(v_user, now());
  perform private.settle_marches(v_user, now());
  perform private.ensure_camps(v_user, now());
  perform private.settle_scouts(v_user, now());
  v_tax := private.settle_keep_tax(v_user, now());
  return private.economy_json(v_user, now())
    || jsonb_build_object('keepTaxPaid', v_tax, 'timeZoneAccepted', v_tz_ok,
      'kingdom', private.kingdom_json(v_user, now()),
      'surge', private.surge_json(v_user, now()),
      'army', private.army_json(v_user, now()),
      'scouts', private.scouts_json(v_user));
end;
$$;

comment on function public.get_kingdom(text, int) is
  'get_economy plus the kingdom, the Mist surge, the army and the scouts. p_top_tier is the highest unit tier the app can show (2 for apps that don''t say).';

revoke all on function public.get_kingdom(text, int) from public, anon;
grant execute on function public.get_kingdom(text, int) to authenticated;
