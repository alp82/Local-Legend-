-- Unit Tier II: stronger units, and upgrading the ones a player has (docs/kingdom.md, "Tiers").
--
-- A unit's recruits arrive as Tier II once its building and the Ruler reach the
-- levels in the economy sheet (rules.units.<unit>.tier2; the matching
-- *_economy_rules.sql migration). A building level's recruit bonus stays as it
-- is. Units already owned stay Tier I until the player pays the difference
-- between the two prices with public.upgrade_units.
--
-- The garrison, marches and surge results count each tier of a unit on its own,
-- under its troop id: the unit's id for Tier I ('pikeman', as before), and the
-- unit's id with '-2' for Tier II ('pikeman-2'). private.troop() gives a troop
-- id its numbers. Rules about a unit (its marching speed, whether it's never lost, whether it
-- stands firm) hold for both of its tiers.
--
-- An app from before this migration keeps working: it doesn't send a tier, so
-- it recruits Tier I at the Tier I price it shows.

set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

comment on column public.player_garrison.unit is
  'The troop: a unit id for Tier I (pikeman), the unit id with -2 for Tier II (pikeman-2). See private.troop.';

alter table public.kingdom_actions drop constraint kingdom_actions_kind_check;
alter table public.kingdom_actions add constraint kingdom_actions_kind_check
  check (kind in ('build', 'recruit', 'upgrade'));
alter table public.kingdom_actions add constraint kingdom_actions_upgrade_check
  check (kind <> 'upgrade' or (unit is not null and count is not null));
comment on table public.kingdom_actions is
  'Constructions, recruitments and unit upgrades, one row per request id. A retried request returns result and changes nothing.';
comment on column public.kingdom_actions.unit is
  'recruit, upgrade: the unit''s id, whatever its tier (a recruitment''s tier is in result).';

alter table public.economy_ledger drop constraint economy_ledger_reason_check;
alter table public.economy_ledger add constraint economy_ledger_reason_check
  check (reason in ('start', 'keep_tax', 'walk', 'terrain', 'build', 'recruit', 'detour', 'surge', 'camp', 'scout',
                    'mine', 'mine_output', 'goal', 'tickets', 'trade', 'spell', 'deed', 'upgrade'));
comment on column public.economy_ledger.ref is
  'walk: the batch id, or close:<session id>. keep_tax and mine_output: the last game day paid. terrain: the area. mine: the site id. tickets: the game week. build, recruit, upgrade, trade, spell: the request id. deed: <deed id>:<tier>.';

-- ---------------------------------------------------------------------------
-- Troops and tiers
-- ---------------------------------------------------------------------------

-- A troop's numbers: the unit's rules with its tier's cost, power, attack, defense and
-- buildingLevel (and rulerLevel and upgradeCost for Tier II), plus `tier`.
-- `id` stays the unit's. Null for an unknown troop.
create function private.troop(p_troop text)
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when r.units ? p_troop then (r.units -> p_troop) - 'tier2' || '{"tier": 1}'::jsonb
    when p_troop like '%-2' and r.units ? left(p_troop, -2)
      then (r.units -> left(p_troop, -2)) - 'tier2' || (r.units -> left(p_troop, -2) -> 'tier2') || '{"tier": 2}'::jsonb
  end
  from (select private.economy_rules() -> 'units' as units) r
$$;

comment on function private.troop(text) is
  'The rules of a troop: a unit id for Tier I, the unit id with -2 for Tier II. Null when unknown.';

-- Why the player can't have p_troop yet, as a refusal without its unit, or null when they can.
create function private.troop_locked(p_user uuid, p_troop jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when private.building_level(p_user, p_troop ->> 'building') < (p_troop ->> 'buildingLevel')::int
      then jsonb_build_object('ok', false, 'reason', 'needs_building', 'building', p_troop ->> 'building',
        'required', (p_troop ->> 'buildingLevel')::int)
    when r.level < (p_troop ->> 'rulerLevel')::int
      then jsonb_build_object('ok', false, 'reason', 'ruler_level', 'required', (p_troop ->> 'rulerLevel')::int,
        'current', r.level)
  end
  from (select private.ruler_level((select e.ruler_xp from public.player_economy e where e.user_id = p_user)) as level) r
$$;

-- ---------------------------------------------------------------------------
-- Recruiting
-- ---------------------------------------------------------------------------

-- Recruits p_count units of p_unit at p_tier into the garrison for p_request_id at p_at.
-- The price and the tier are the ones the app showed: Tier II only once it's open, Tier I
-- always (a Tier I recruit and its upgrade cost the same as a Tier II recruit).
drop function private.recruit(uuid, text, int, uuid, timestamptz);
create function private.recruit(p_user uuid, p_unit text, p_count int, p_request_id uuid, p_at timestamptz, p_tier int default 1)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_troop text := case when p_tier = 2 then p_unit || '-2' else p_unit end;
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
  if p_tier is null or p_tier not in (1, 2) then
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

comment on function private.recruit(uuid, text, int, uuid, timestamptz, int) is
  'Recruits units of a tier into the garrison from this week''s and last week''s recruits, if the balances allow. Once per request id.';

-- ---------------------------------------------------------------------------
-- Upgrading
-- ---------------------------------------------------------------------------

-- Upgrades p_count Tier I units of p_unit to Tier II for p_request_id at p_at,
-- for the difference between the two prices. Only units at home: an army on a
-- march can be upgraded once it's back. Returns {ok: true, unit, count, cost,
-- garrison (the Tier II units there now)} or {ok: false, reason, ...}:
-- needs_building, ruler_level, not_enough_units, not_enough.
create function private.upgrade_units(p_user uuid, p_unit text, p_count int, p_request_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_def jsonb := private.troop(p_unit || '-2');
  v_locked jsonb;
  v public.player_economy;
  v_prior jsonb;
  t record;
  v_have int;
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
    return v_locked || jsonb_build_object('unit', p_unit, 'tier', 2);
  end if;

  select coalesce((select g.count from public.player_garrison g where g.user_id = p_user and g.unit = p_unit), 0)
  into v_have;
  if p_count > v_have then
    return jsonb_build_object('ok', false, 'reason', 'not_enough_units', 'unit', p_unit, 'available', v_have);
  end if;

  select jsonb_object_agg(r.key, (r.value #>> '{}')::numeric * p_count) into v_cost
  from jsonb_each(v_def -> 'upgradeCost') r;
  v_missing := private.missing(v, v_cost);
  if v_missing is not null then
    return jsonb_build_object('ok', false, 'reason', 'not_enough', 'unit', p_unit, 'count', p_count,
      'missing', v_missing);
  end if;

  perform private.credit(p_user, 'upgrade', p_request_id::text,
    -(v_cost ->> 'gold')::numeric, -(v_cost ->> 'wood')::numeric, -(v_cost ->> 'stone')::numeric,
    -(v_cost ->> 'crystal')::numeric, -(v_cost ->> 'gems')::numeric, 0,
    jsonb_build_object('unit', p_unit, 'count', p_count));

  update public.player_garrison g set count = g.count - p_count, updated_at = p_at
  where g.user_id = p_user and g.unit = p_unit;
  insert into public.player_garrison as g (user_id, unit, count, updated_at)
  values (p_user, p_unit || '-2', p_count, p_at)
  on conflict (user_id, unit) do update set count = g.count + excluded.count, updated_at = excluded.updated_at
  returning g.count into v_garrison;

  v_result := jsonb_build_object('ok', true, 'duplicate', false, 'unit', p_unit, 'count', p_count,
    'cost', v_cost, 'garrison', v_garrison);
  select * into t from private.kingdom_today(p_user, p_at);
  insert into public.kingdom_actions (user_id, request_id, kind, game_day, unit, count, result, created_at)
  values (p_user, p_request_id, 'upgrade', t.today, p_unit, p_count, v_result, p_at);

  return v_result;
end;
$$;

comment on function private.upgrade_units(uuid, text, int, uuid, timestamptz) is
  'Upgrades Tier I units at home to Tier II for the difference in price, once per request id.';

-- ---------------------------------------------------------------------------
-- Analytics: recruits say their tier, and upgrades are their own event
-- ---------------------------------------------------------------------------

alter table public.analytics_events drop constraint analytics_events_event_check;
alter table public.analytics_events add constraint analytics_events_event_check check (event in (
  'app_open', 'walk_batch', 'detour_offered', 'detour_collected',
  'building_built', 'units_recruited', 'units_upgraded', 'surge_result'));

create or replace function private.analytics_kingdom_action()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind = 'build' then
    perform private.record_event(new.user_id, 'building_built', new.request_id::text, new.game_day, new.created_at,
      jsonb_build_object('building', new.building, 'level', new.level));
  elsif new.kind = 'upgrade' then
    perform private.record_event(new.user_id, 'units_upgraded', new.request_id::text, new.game_day, new.created_at,
      jsonb_build_object('unit', new.unit, 'count', new.count));
  else
    perform private.record_event(new.user_id, 'units_recruited', new.request_id::text, new.game_day, new.created_at,
      jsonb_build_object('unit', new.unit, 'tier', coalesce((new.result ->> 'tier')::int, 1), 'count', new.count));
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- The surge: each tier defends with its own power
-- ---------------------------------------------------------------------------

create or replace function private.surge_numbers(p_user uuid, p_week date, p_known date default null)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_rules jsonb := private.economy_rules();
  v_mist jsonb := v_rules -> 'mist';
  s record;
  v_season record;
  v_tz text := private.player_time_zone(p_user);
  v_due timestamptz := private.game_day_start(p_week + 7, v_tz);
  v_signup date := private.signup_day(p_user);
  v_first boolean;
  v_not_yet boolean;
  v_rested boolean;
  v_factor numeric;
  v_pressure numeric;
  v_keep int := private.keep_level(p_user);
  v_draw numeric;
  l record;
  v_effective numeric;
  v_strength numeric;
  v_walls int := private.building_level(p_user, 'walls');
  v_walls_def numeric;
  v_power numeric;
  v_tower int := private.building_level(p_user, 'watchtower');
  v_bonus numeric;
  v_defense numeric;
  v_held boolean;
  v_share numeric := 0;
  v_cells_lost int := 0;
  v_units jsonb;
begin
  select * into s from private.surge_settings();
  select * into v_season from private.season_of(p_week);

  v_not_yet := v_signup is null or (p_week + 6) - v_signup < s.first_surge_min_days;
  v_rested := exists (select 1 from private.rest_days(p_user, p_week + 6, p_known) r where r.day = p_week + 6);
  v_first := not exists (
    select 1 from public.surge_results r
    where r.user_id = p_user and r.week < p_week and r.outcome in ('held', 'broke_through'));
  v_factor := case when v_first then s.first_surge_factor else 1 end;
  v_pressure := v_season.pressure * v_factor;

  v_draw := s.keep_draw[least(greatest(v_keep, 1), array_length(s.keep_draw, 1))];

  select
    count(*) filter (where kind = 'frontier') as frontier_cells,
    count(*) filter (where kind = 'home') as home_cells,
    count(*) filter (where kind = 'road') as road_cells,
    coalesce(sum(km) filter (where kind = 'frontier'), 0) as frontier_km,
    coalesce(sum(km) filter (where kind = 'frontier' and faded), 0) as faded_km
  into l
  from private.surge_land(p_user, p_week, v_due);

  v_effective := l.frontier_km + ((v_mist -> 'fadedLand' ->> 'multiplier')::numeric - 1) * l.faded_km;
  v_strength := round(v_pressure * (v_draw + (v_mist ->> 'strengthPerFrontierKm')::numeric * v_effective), 2);

  v_walls_def := case when v_walls > 0
    then (v_rules -> 'buildings' -> 'walls' -> 'levels' -> (v_walls - 1) -> 'effects' ->> 'defense')::numeric else 0 end;
  select coalesce(sum(g.count * (private.troop(g.unit) ->> 'power')::numeric), 0) into v_power
  from public.player_garrison g where g.user_id = p_user;
  v_bonus := case when v_tower > 0
    then coalesce((v_rules -> 'buildings' -> 'watchtower' -> 'levels' -> (v_tower - 1) -> 'effects' ->> 'defenseBonus')::numeric, 0)
    else 0 end;
  v_defense := round((v_walls_def + v_power) * (1 + v_bonus) * (1 + private.hero_bonus(p_user, 'defense')), 2);

  v_held := v_defense >= v_strength;
  if not v_held then
    v_share := least((v_mist ->> 'maxLandLossPerWeek')::numeric,
      (v_mist ->> 'landLossScale')::numeric * (v_strength - v_defense) / v_strength);

    v_cells_lost := case when private.has_grail(p_user) then 0 else floor(v_share * l.frontier_cells)::int end;
  end if;

  select coalesce(jsonb_object_agg(g.unit, floor(g.count *
      case when v_held then (v_mist -> 'garrisonLoss' ->> 'held')::numeric
           else (v_mist -> 'garrisonLoss' ->> 'brokeThrough')::numeric
             * case when private.troop(g.unit) ->> 'id' = any (s.stand_firm_units) then s.stand_firm_factor else 1 end
      end)::int), '{}'::jsonb)
  into v_units
  from public.player_garrison g where g.user_id = p_user and g.count > 0;

  return jsonb_build_object(
    'week', p_week, 'dueAt', v_due,
    'season', v_season.season, 'seasonWeek', v_season.season_week, 'seasonPressure', round(v_season.pressure, 4),
    'firstSurge', v_first, 'gentle', v_first, 'pressure', round(v_pressure, 4),
    'notYet', v_not_yet, 'rested', v_rested,
    'keepLevel', v_keep, 'keepDraw', v_draw,
    'frontierCells', l.frontier_cells, 'homeCells', l.home_cells, 'roadCells', l.road_cells,
    'frontierKm', round(l.frontier_km, 3), 'fadedKm', round(l.faded_km, 3), 'effectiveKm', round(v_effective, 3),
    'strength', v_strength,
    'wallsLevel', v_walls, 'wallsDefense', v_walls_def, 'garrisonPower', v_power,
    'watchtowerBonus', v_bonus, 'defense', v_defense,
    'held', v_held, 'partlyHeld', not v_held and v_defense >= s.partly_held_share * v_strength,
    'landLossShare', round(v_share, 4), 'cellsLost', v_cells_lost, 'unitsLost', v_units);
end;
$$;

-- ---------------------------------------------------------------------------
-- Marches: each tier fights with its own Attack
-- ---------------------------------------------------------------------------

create or replace function private.fight(p_march bigint)
returns void
language plpgsql
set search_path = ''
as $$
declare
  s record;
  rs record;
  m public.marches;
  c public.mist_camps;
  v_target extensions.geometry;
  v_k float8;
  v_led boolean;
  v_attack numeric;
  v_won boolean;
  v_trap boolean := false;
  v_share numeric;
  v_lost jsonb;
  v_loot jsonb;
  v_left bigint[];
  v_required numeric;
  v_cells int;
begin
  select * into m from public.marches where id = p_march;
  if not found or m.fought_at is not null then
    return;
  end if;
  select * into s from private.camp_settings();
  select * into rs from private.reclaim_settings();
  if m.kind = 'camp' then
    select * into c from public.mist_camps where id = m.camp_id;
    v_target := c.geom;
  else
    v_target := m.target;
  end if;

  v_k := private.mercator_scale(extensions.st_y(extensions.st_transform(v_target, 3857)));
  v_led := exists (
    select 1 from public.walk_points w
    where w.user_id = m.user_id
      and w.recorded_at between m.departed_at and m.arrive_at
      and extensions.st_dwithin(extensions.st_transform(w.geom, 3857), extensions.st_transform(v_target, 3857),
        greatest(s.lead_radius_m, private.hero_bonus(m.user_id, 'lead_radius_m')) * v_k));
  v_attack := round(m.attack * (1 + case when v_led then s.lead_bonus else 0 end)
    * (1 + case when m.kind = 'camp' then private.hero_bonus(m.user_id, 'attack') else 0 end), 2);

  if m.kind = 'camp' then

    v_trap := c.scenario = 'trap' and c.defeated_at is null;
    if v_trap then
      v_won := false;
      v_share := coalesce((select (e ->> 'trapLoss')::numeric
        from jsonb_array_elements((select ls.scenarios from private.lair_settings() ls)) e
        where e ->> 'id' = 'trap'), 0.5);
    else
      v_won := c.defeated_at is null and v_attack >= c.defense;
      v_share := case when v_won
        then least(s.win_loss_max, greatest(s.win_loss_min, s.win_loss_scale * (c.defense / greatest(v_attack, 1)) ^ 2))
        else s.defeat_loss end;
    end if;
  else
    select array_agg(x) into v_left
    from unnest(m.cells) x
    where not exists (select 1 from public.claimed_cells cc where cc.user_id = m.user_id and cc.cell = x);
    v_required := coalesce(array_length(v_left, 1), 0) * rs.attack_per_cell;
    v_won := v_attack >= v_required;
    v_share := rs.loss_share;
  end if;

  select coalesce(jsonb_object_agg(u.key, case when private.troop(u.key) ->> 'id' = any (s.never_lost) and not v_trap then 0
      else floor(u.value::int * v_share)::int end), '{}'::jsonb)
  into v_lost
  from jsonb_each_text(m.units) u;

  if m.kind = 'camp' then
    if v_won then
      v_loot := c.loot;
      perform private.credit(m.user_id, 'camp', m.id::text,
        (c.loot ->> 'gold')::numeric, (c.loot ->> 'wood')::numeric, (c.loot ->> 'stone')::numeric,
        (c.loot ->> 'crystal')::numeric, (c.loot ->> 'gems')::numeric, (c.loot ->> 'xp')::numeric,
        jsonb_build_object('camp', c.id, 'kind', c.kind, 'scenario', c.scenario));
    end if;
    if v_won or v_trap then
      update public.mist_camps set defeated_at = m.arrive_at where id = c.id;
    end if;
    update public.marches
    set fought_at = m.arrive_at,
      result = jsonb_build_object('won', v_won, 'attack', v_attack,
        'defense', case when v_trap then null else c.defense end, 'led', v_led,
        'lossShare', round(v_share, 4), 'lost', v_lost, 'loot', v_loot,
        'scenario', c.scenario, 'trap', v_trap)
    where id = m.id;
  else
    v_cells := 0;
    if v_won and v_left is not null then
      insert into public.claimed_cells (user_id, cell, first_claimed_at)
      select m.user_id, x, m.arrive_at from unnest(v_left) x
      on conflict do nothing;
      get diagnostics v_cells = row_count;
    end if;
    update public.marches
    set fought_at = m.arrive_at,
      result = jsonb_build_object('won', v_won, 'attack', v_attack, 'defense', v_required, 'led', v_led,
        'lossShare', round(v_share, 4), 'lost', v_lost, 'loot', null, 'cells', v_cells)
    where id = m.id;
  end if;
end;
$$;

create or replace function private.send_army(p_user uuid, p_camp bigint, p_units jsonb, p_request_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  s record;
  v_troop jsonb;
  v_prior public.marches;
  c public.mist_camps;
  v_day date;
  u record;
  v_have int;
  v_total int := 0;
  v_attack numeric := 0;
  v_speed numeric;
  v_travel interval;
  v_march public.marches;
begin
  if p_request_id is null then
    raise exception 'request id is required' using errcode = '22023';
  end if;
  if p_units is null or jsonb_typeof(p_units) <> 'object' then
    raise exception 'units must be an object of unit counts' using errcode = '22023';
  end if;
  for u in select key, value from jsonb_each(p_units) loop
    if private.troop(u.key) is null or jsonb_typeof(u.value) <> 'number'
      or (u.value #>> '{}')::numeric <> floor((u.value #>> '{}')::numeric) or (u.value #>> '{}')::numeric < 0 then
      raise exception 'bad unit count for %', u.key using errcode = '22023';
    end if;
  end loop;

  perform private.ensure_economy(p_user);
  select * into v_prior from public.marches where user_id = p_user and request_id = p_request_id;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'march', private.march_json(v_prior));
  end if;

  perform private.settle_marches(p_user, p_at);
  select * into s from private.camp_settings();
  v_day := private.game_day(p_at, private.player_time_zone(p_user));

  select * into c from public.mist_camps where id = p_camp and user_id = p_user and day = v_day;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_camp');
  end if;
  if c.defeated_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'camp_defeated');
  end if;
  if exists (select 1 from public.marches m where m.user_id = p_user and m.returned_at is null) then
    return jsonb_build_object('ok', false, 'reason', 'army_away');
  end if;

  for u in select key, (value #>> '{}')::int as n from jsonb_each(p_units) where (value #>> '{}')::int > 0 loop
    select coalesce((select g.count from public.player_garrison g where g.user_id = p_user and g.unit = u.key), 0)
    into v_have;
    if u.n > v_have then
      return jsonb_build_object('ok', false, 'reason', 'not_enough_units', 'unit', u.key, 'available', v_have);
    end if;
    v_total := v_total + u.n;
    v_troop := private.troop(u.key);
    v_attack := v_attack + u.n * (v_troop ->> 'attack')::numeric;
    v_speed := least(v_speed, (s.unit_speed_kmh ->> (v_troop ->> 'id'))::numeric);
  end loop;
  if v_total = 0 then
    return jsonb_build_object('ok', false, 'reason', 'no_units');
  end if;

  update public.player_garrison g
  set count = g.count - (p_units ->> g.unit)::int, updated_at = p_at
  where g.user_id = p_user and coalesce((p_units ->> g.unit)::int, 0) > 0;

  v_travel := make_interval(secs => round(c.distance_m / (v_speed * (1 + private.hero_bonus(p_user, 'speed')) * 1000 / 3600.0))::float8);
  insert into public.marches (user_id, request_id, camp_id, units, attack, departed_at, arrive_at, return_at)
  values (p_user, p_request_id, c.id,
    (select jsonb_object_agg(key, (value #>> '{}')::int) from jsonb_each(p_units) where (value #>> '{}')::int > 0),
    v_attack, p_at, p_at + v_travel, p_at + 2 * v_travel)
  returning * into v_march;

  return jsonb_build_object('ok', true, 'duplicate', false, 'march', private.march_json(v_march));
end;
$$;

create or replace function private.send_reclaim(p_user uuid, p_lat float8, p_lng float8, p_units jsonb, p_request_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  s record;
  cs record;
  v_troop jsonb;
  v_prior public.marches;
  v_home extensions.geometry;
  v_point extensions.geometry;
  v_preview jsonb;
  v_cells bigint[];
  u record;
  v_have int;
  v_total int := 0;
  v_attack numeric := 0;
  v_speed numeric;
  v_travel interval;
  v_march public.marches;
begin
  if p_request_id is null then
    raise exception 'request id is required' using errcode = '22023';
  end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 85 or abs(p_lng) > 180 then
    raise exception 'a position is required' using errcode = '22023';
  end if;
  if p_units is null or jsonb_typeof(p_units) <> 'object' then
    raise exception 'units must be an object of unit counts' using errcode = '22023';
  end if;
  for u in select key, value from jsonb_each(p_units) loop
    if private.troop(u.key) is null or jsonb_typeof(u.value) <> 'number'
      or (u.value #>> '{}')::numeric <> floor((u.value #>> '{}')::numeric) or (u.value #>> '{}')::numeric < 0 then
      raise exception 'bad unit count for %', u.key using errcode = '22023';
    end if;
  end loop;

  perform private.ensure_economy(p_user);
  select * into v_prior from public.marches where user_id = p_user and request_id = p_request_id;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'march', private.march_json(v_prior));
  end if;

  perform private.settle_marches(p_user, p_at);
  select * into s from private.reclaim_settings();
  select * into cs from private.camp_settings();
  v_home := private.home_point(p_user);
  if v_home is null then
    return jsonb_build_object('ok', false, 'reason', 'no_home');
  end if;
  v_preview := private.reclaim_preview(p_user, p_lat, p_lng);
  select array_agg(value::bigint order by value::bigint) into v_cells from jsonb_array_elements_text(v_preview -> 'cells');
  if v_cells is null then
    return jsonb_build_object('ok', false, 'reason', 'nothing_to_reclaim');
  end if;
  if exists (select 1 from public.marches m where m.user_id = p_user and m.returned_at is null) then
    return jsonb_build_object('ok', false, 'reason', 'army_away');
  end if;

  for u in select key, (value #>> '{}')::int as n from jsonb_each(p_units) where (value #>> '{}')::int > 0 loop
    select coalesce((select g.count from public.player_garrison g where g.user_id = p_user and g.unit = u.key), 0)
    into v_have;
    if u.n > v_have then
      return jsonb_build_object('ok', false, 'reason', 'not_enough_units', 'unit', u.key, 'available', v_have);
    end if;
    v_total := v_total + u.n;
    v_troop := private.troop(u.key);
    v_attack := v_attack + u.n * (v_troop ->> 'attack')::numeric;
    v_speed := least(v_speed, (cs.unit_speed_kmh ->> (v_troop ->> 'id'))::numeric);
  end loop;
  if v_total = 0 then
    return jsonb_build_object('ok', false, 'reason', 'no_units');
  end if;
  if v_attack < (v_preview ->> 'required')::numeric then
    return jsonb_build_object('ok', false, 'reason', 'too_weak', 'required', (v_preview ->> 'required')::numeric, 'attack', v_attack);
  end if;

  update public.player_garrison g
  set count = g.count - (p_units ->> g.unit)::int, updated_at = p_at
  where g.user_id = p_user and coalesce((p_units ->> g.unit)::int, 0) > 0;

  v_point := extensions.st_setsrid(extensions.st_point(p_lng, p_lat), 4326);
  v_travel := make_interval(secs => round(coalesce((v_preview ->> 'distanceM')::numeric, 0) / (v_speed * (1 + private.hero_bonus(p_user, 'speed')) * 1000 / 3600.0))::float8);
  insert into public.marches (user_id, request_id, kind, camp_id, target, cells, units, attack, departed_at, arrive_at, return_at)
  values (p_user, p_request_id, 'reclaim', null, v_point, v_cells,
    (select jsonb_object_agg(key, (value #>> '{}')::int) from jsonb_each(p_units) where (value #>> '{}')::int > 0),
    v_attack, p_at, p_at + v_travel, p_at + 2 * v_travel)
  returning * into v_march;

  return jsonb_build_object('ok', true, 'duplicate', false, 'march', private.march_json(v_march));
end;
$$;

-- ---------------------------------------------------------------------------
-- Public API
-- ---------------------------------------------------------------------------

-- The signature changes, so the old function goes: an app that doesn't send p_tier calls this
-- one and gets Tier I.
drop function public.recruit_units(text, int, uuid);
create function public.recruit_units(p_unit text, p_count int, p_request_id uuid, p_tier int default 1)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_result jsonb;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  perform private.settle_surge(v_user, now());
  perform private.settle_marches(v_user, now());
  v_result := private.recruit(v_user, p_unit, p_count, p_request_id, now(), p_tier);
  return v_result || jsonb_build_object('economy', private.economy_json(v_user, now()),
    'kingdom', private.kingdom_json(v_user, now()));
end;
$$;

comment on function public.recruit_units(text, int, uuid, int) is
  'Recruits units of a tier (1 by default) into the garrison, once per request id. Returns {ok, ...} with the economy and kingdom after it.';

create function public.upgrade_units(p_unit text, p_count int, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_result jsonb;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  perform private.settle_surge(v_user, now());
  perform private.settle_marches(v_user, now());
  v_result := private.upgrade_units(v_user, p_unit, p_count, p_request_id, now());
  return v_result || jsonb_build_object('economy', private.economy_json(v_user, now()),
    'kingdom', private.kingdom_json(v_user, now()));
end;
$$;

comment on function public.upgrade_units(text, int, uuid) is
  'Upgrades Tier I units at home to Tier II, once per request id. Returns {ok, ...} with the economy and kingdom after it.';

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.recruit_units(text, int, uuid, int) from public, anon;
revoke all on function public.upgrade_units(text, int, uuid) from public, anon;
grant execute on function public.recruit_units(text, int, uuid, int) to authenticated;
grant execute on function public.upgrade_units(text, int, uuid) to authenticated;
