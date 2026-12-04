-- Daily monster lairs with hidden scenarios, scouting by Watchtower level, and
-- detours near the castle on weekdays (docs/camps.md, docs/scouts.md,
-- docs/detours.md).
--
-- Lairs (Mist camps) now appear every game day instead of every week: up to
-- three a day, one per tier, as before. Each hides one of six scenarios that
-- changes its Defense and spoils: an ordinary lair, a treasure hoard, an empty
-- lair, sleeping monsters, a war host, or a trap that costs the army half of
-- every unit it sends. The player doesn't see the scenario, only what it could
-- be: four possibilities without a Watchtower, fewer as the Watchtower grows,
-- and the truth from level 5. A fight reveals it.
--
-- Detour offers are placed around the castle (home) from Monday to Friday, and
-- around the routes the player walks often on Saturday and Sunday, as before.

set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- Detours near the castle
-- ---------------------------------------------------------------------------

-- ISO weekdays (1 = Monday … 7 = Sunday) whose offers are placed around home.
create function private.detour_home_days()
returns int[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select array[1, 2, 3, 4, 5]
$$;

comment on function private.detour_home_days() is
  'Weekdays (ISO, 1 = Monday) whose detour offers are placed around the castle instead of the player''s routes (docs/detours.md). A placeholder.';

alter table public.detour_days drop constraint detour_days_source_check;
alter table public.detour_days add constraint detour_days_source_check
  check (source in ('home', 'routes', 'recent', 'land', 'position'));

-- On home days, the castle (home) is the anchor. As in 20261115180000_detours.sql otherwise.
create or replace function private.detour_anchors(
  p_user uuid, p_day date, p_lat float8, p_lng float8,
  out source text, out route extensions.geometry
)
language plpgsql
stable
set search_path = ''
as $$
declare
  d record;
  v_shift int;
begin
  select * into d from private.detour_rules();
  source := null;
  route := null;

  -- New: on a home day, offers sit around the castle.
  if extract(isodow from p_day)::int = any (private.detour_home_days()) then
    route := private.home_point(p_user);
    if route is not null then
      source := 'home';
      return;
    end if;
  end if;

  select extensions.st_collect(extensions.st_centroid(private.tile_envelope(t.tile, d.route_zoom)))
  into route
  from (
    select r.tile from public.route_tiles r
    where r.user_id = p_user and r.game_day >= p_day - d.route_window_days and r.game_day < p_day
    group by r.tile
    having count(*) >= d.route_min_days
    order by count(*) desc, r.tile
    limit d.max_anchors
  ) t;
  if route is not null then
    source := 'routes';
    return;
  end if;

  select extensions.st_collect(extensions.st_centroid(private.tile_envelope(t.tile, d.route_zoom)))
  into route
  from (
    select r.tile from public.route_tiles r
    where r.user_id = p_user and r.game_day >= p_day - d.route_window_days and r.game_day <= p_day
    group by r.tile
    order by count(*) desc, max(r.game_day) desc, r.tile
    limit d.max_anchors
  ) t;
  if route is not null then
    source := 'recent';
    return;
  end if;

  v_shift := (select cell_zoom from private.claim_rules()) - d.route_zoom;
  select extensions.st_collect(extensions.st_centroid(private.tile_envelope(t.tile, d.route_zoom)))
  into route
  from (
    select distinct ((c.cell / n) >> v_shift) * (n >> v_shift) + ((c.cell % n) >> v_shift) as tile
    from public.claimed_cells c,
      (select (2 ^ (select cell_zoom from private.claim_rules()))::bigint as n) k
    where c.user_id = p_user
    order by 1
    limit d.max_anchors
  ) t;
  if route is not null then
    source := 'land';
    return;
  end if;

  if p_lat between -85 and 85 and p_lng between -180 and 180 then
    route := extensions.st_transform(extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326), 3857);
    source := 'position';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lair settings (none of these are in the economy sheet yet)
-- ---------------------------------------------------------------------------

create function private.lair_settings(
  out scenarios jsonb, -- What a lair can hide: weight (chance), Defense and loot multipliers, XP multiplier, and a trap's loss.
  out intel jsonb      -- Possibilities shown, by Watchtower level (index 0 = no Watchtower).
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select
    '[{"id": "ordinary", "weight": 30, "defense": 1,   "loot": 1,   "xp": 1},
      {"id": "hoard",    "weight": 15, "defense": 1.2, "loot": 2.5, "xp": 1},
      {"id": "sleeping", "weight": 15, "defense": 0.5, "loot": 1,   "xp": 1},
      {"id": "empty",    "weight": 15, "defense": 0.3, "loot": 0,   "xp": 0.5},
      {"id": "warhost",  "weight": 15, "defense": 2.5, "loot": 1.5, "xp": 2},
      {"id": "trap",     "weight": 10, "defense": 0.8, "loot": 0,   "xp": 0, "trapLoss": 0.5}]'::jsonb,
    '[4, 3, 3, 2, 2, 1, 1, 1]'::jsonb
$$;

comment on function private.lair_settings() is
  'Lair scenarios and how much the Watchtower reveals: placeholders until the economy sheet has them (docs/camps.md).';

-- ---------------------------------------------------------------------------
-- Tables: a day per lair, its scenario, and the tier's own Defense and loot
-- ---------------------------------------------------------------------------

alter table public.mist_camps add column day date null;
alter table public.mist_camps add column scenario text null;
alter table public.mist_camps add column base_defense numeric null;
alter table public.mist_camps add column base_loot jsonb null;

update public.mist_camps set day = week, scenario = 'ordinary', base_defense = defense, base_loot = loot;

alter table public.mist_camps alter column day set not null;
alter table public.mist_camps alter column scenario set not null;
alter table public.mist_camps alter column base_defense set not null;
alter table public.mist_camps alter column base_loot set not null;
alter table public.mist_camps add constraint mist_camps_scenario_check
  check (scenario in ('ordinary', 'hoard', 'sleeping', 'empty', 'warhost', 'trap'));

alter table public.mist_camps drop constraint mist_camps_user_id_week_tier_key;
alter table public.mist_camps add constraint mist_camps_user_id_day_tier_key unique (user_id, day, tier);

comment on table public.mist_camps is
  'Monster lairs in the Mist around a player''s home, one per tier and game day. Written only by the camp functions; owner-readable, except what the lair hides.';
comment on column public.mist_camps.week is 'The game week of the lair''s day.';
comment on column public.mist_camps.day is 'The game day the lair stands on the map.';
comment on column public.mist_camps.scenario is 'What the lair hides (private.lair_settings): not readable by the player until a fight reveals it.';
comment on column public.mist_camps.defense is 'The lair''s true Defense, its scenario applied. Hidden from the player.';
comment on column public.mist_camps.loot is 'The lair''s true loot, its scenario applied. Hidden from the player.';
comment on column public.mist_camps.base_defense is 'The tier''s Defense at the Keep level, before the scenario.';
comment on column public.mist_camps.base_loot is 'The tier''s loot at the Keep level, before the scenario.';

-- Players read their lairs, but not what they hide: the API shows the possibilities.
revoke select on table public.mist_camps from authenticated;
grant select (id, user_id, week, day, tier, kind, spot_id, spot_kind, spot_subtype, name, geom, distance_m,
  created_at, defeated_at, scouted_at) on table public.mist_camps to authenticated;

-- ---------------------------------------------------------------------------
-- Scenarios
-- ---------------------------------------------------------------------------

-- A lair's loot under a scenario: the tier's loot × the scenario's loot (XP × its xp).
create function private.lair_loot(p_base jsonb, p_scenario jsonb)
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $$
  select jsonb_build_object(
    'gold', round((p_base ->> 'gold')::numeric * (p_scenario ->> 'loot')::numeric, -1),
    'wood', round((p_base ->> 'wood')::numeric * (p_scenario ->> 'loot')::numeric),
    'stone', round((p_base ->> 'stone')::numeric * (p_scenario ->> 'loot')::numeric),
    'crystal', round((p_base ->> 'crystal')::numeric * (p_scenario ->> 'loot')::numeric),
    'gems', round((p_base ->> 'gems')::numeric * (p_scenario ->> 'loot')::numeric),
    'xp', round((p_base ->> 'xp')::numeric * (p_scenario ->> 'xp')::numeric))
$$;

-- What the player can see a lair might hide: the true scenario and, without a
-- Watchtower, three decoys; fewer decoys as the Watchtower grows, none from
-- level 5. The decoys come in a fixed order per lair, so a higher level only
-- removes possibilities and never shows new ones. Each possibility with the
-- Defense and loot it would have, in the settings' order (never truth first).
create function private.lair_possible(p_camp public.mist_camps, p_level int)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with s as (
    select * from private.lair_settings()
  ),
  sc as (
    select e.value as v, e.ordinality as i
    from s, jsonb_array_elements(s.scenarios) with ordinality e
  ),
  ranked as (
    select sc.v, sc.i,
      case when sc.v ->> 'id' = p_camp.scenario then 0
        else row_number() over (partition by sc.v ->> 'id' = p_camp.scenario
          order by private.unit_hash(p_camp.id::text || ':decoy:' || (sc.v ->> 'id')), sc.i)
      end as rank
    from sc
  )
  select jsonb_agg(jsonb_build_object(
      'scenario', r.v ->> 'id',
      'defense', round(p_camp.base_defense * (r.v ->> 'defense')::numeric),
      'loot', private.lair_loot(p_camp.base_loot, r.v))
    order by r.i)
  from ranked r, s
  where r.rank < (s.intel ->> least(greatest(p_level, 0), jsonb_array_length(s.intel) - 1))::int
$$;

comment on function private.lair_possible(public.mist_camps, int) is
  'What a lair could hide, as the player sees it at a Watchtower level: [{scenario, defense, loot}], the truth among them.';

-- ---------------------------------------------------------------------------
-- Camps: placed every game day, each with a scenario
-- ---------------------------------------------------------------------------

-- As in 20261204090000_mist_camps.sql, but per game day, and each lair rolls
-- its scenario (a per-player, per-day, per-tier hash weighted by the
-- scenarios' weights), which sets its true Defense and loot.
create or replace function private.ensure_camps(p_user uuid, p_at timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  s record;
  ls record;
  v_day date := private.game_day(p_at, private.player_time_zone(p_user));
  v_home extensions.geometry := private.home_point(p_user);
  v_k float8;
  v_keep int;
  v_zoom int := (select r.cell_zoom from private.claim_rules() r);
  t jsonb;
  v_spot record;
  v_d numeric;
  v_l numeric;
  v_base_defense numeric;
  v_base_loot jsonb;
  v_total numeric;
  v_roll numeric;
  v_scenario jsonb;
  sc jsonb;
begin
  if v_home is null then
    return;
  end if;
  select * into s from private.camp_settings();
  select * into ls from private.lair_settings();
  v_k := private.mercator_scale(extensions.st_y(v_home));
  v_keep := private.keep_level(p_user);
  v_d := 1 + s.keep_defense_growth * (greatest(v_keep, 1) - 1);
  v_l := 1 + s.keep_loot_growth * (greatest(v_keep, 1) - 1);
  select sum((e ->> 'weight')::numeric) into v_total from jsonb_array_elements(ls.scenarios) e;

  for t in select value from jsonb_array_elements(s.tiers) order by (value ->> 'tier')::int loop
    continue when exists (
      select 1 from public.mist_camps c where c.user_id = p_user and c.day = v_day and c.tier = (t ->> 'tier')::int);

    select sp.id, sp.kind, sp.subtype, sp.name, sp.geom,
      extensions.st_distance(extensions.st_transform(sp.geom, 3857), v_home) / v_k as dist_m
    into v_spot
    from public.detour_spots sp
    where sp.geom operator(extensions.&&) extensions.st_transform(
        extensions.st_expand(v_home, (t ->> 'maxM')::float8 * v_k), 4326)
      and sp.kind = any (s.spot_kinds)
      and extensions.st_distance(extensions.st_transform(sp.geom, 3857), v_home) / v_k
        between (t ->> 'minM')::float8 and (t ->> 'maxM')::float8
      and not exists (
        select 1 from public.claimed_cells cc
        where cc.user_id = p_user and cc.cell = private.tile_of(extensions.st_transform(sp.geom, 3857), v_zoom))
      and not exists (
        select 1 from public.mist_camps c
        where c.user_id = p_user and c.day = v_day
          and extensions.st_distance(extensions.st_transform(c.geom, 3857), extensions.st_transform(sp.geom, 3857))
            < s.min_apart_m * v_k)
    order by private.unit_hash(p_user::text || v_day::text || (t ->> 'tier') || sp.id::text), sp.id
    limit 1;

    continue when not found;

    -- The scenario: the first whose running weight passes the roll.
    v_roll := private.unit_hash(p_user::text || v_day::text || (t ->> 'tier') || ':scenario')::numeric * v_total;
    v_scenario := null;
    for sc in select value from jsonb_array_elements(ls.scenarios) loop
      v_roll := v_roll - (sc ->> 'weight')::numeric;
      if v_roll < 0 then
        v_scenario := sc;
        exit;
      end if;
    end loop;
    v_scenario := coalesce(v_scenario, ls.scenarios -> 0);

    v_base_defense := round((t ->> 'defense')::numeric * v_d);
    v_base_loot := jsonb_build_object(
      'gold', round((t -> 'loot' ->> 'gold')::numeric * v_l, -1),
      'wood', round((t -> 'loot' ->> 'wood')::numeric * v_l),
      'stone', round((t -> 'loot' ->> 'stone')::numeric * v_l),
      'crystal', round((t -> 'loot' ->> 'crystal')::numeric * v_l),
      'gems', round((t -> 'loot' ->> 'gems')::numeric * v_l),
      'xp', round((t -> 'loot' ->> 'xp')::numeric * v_l));

    insert into public.mist_camps (user_id, week, day, tier, kind, spot_id, spot_kind, spot_subtype, name, geom,
      distance_m, scenario, base_defense, base_loot, defense, loot, created_at)
    values (p_user, private.game_week(v_day), v_day, (t ->> 'tier')::int, t ->> 'kind', v_spot.id, v_spot.kind,
      v_spot.subtype, v_spot.name, v_spot.geom, round(v_spot.dist_m::numeric), v_scenario ->> 'id',
      v_base_defense, v_base_loot, round(v_base_defense * (v_scenario ->> 'defense')::numeric),
      private.lair_loot(v_base_loot, v_scenario), p_at)
    on conflict (user_id, day, tier) do nothing;
  end loop;
end;
$$;

comment on function private.ensure_camps(uuid, timestamptz) is
  'Places the day''s missing lairs around the player''s home, one per tier, at unclaimed detour spots, each with its hidden scenario.';

-- ---------------------------------------------------------------------------
-- The fight: a trap, and the scenario revealed
-- ---------------------------------------------------------------------------

-- As in 20261205090000_heroes.sql, except where marked: a trap springs on
-- arrival whatever the Attack (no loot, its trapLoss of every unit sent, Archers
-- too) and the lair is spent; the result says the scenario.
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
    -- New: the trap.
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

  select coalesce(jsonb_object_agg(u.key, case when u.key = any (s.never_lost) and not v_trap then 0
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

comment on column public.marches.result is
  '{won, attack (with the lead bonus), defense (null for a trap), led, lossShare, lost {unit: n}, loot or null, scenario, trap}; reclaims add cells.';

-- As in 20261205090000_heroes.sql, but a lair belongs to today, not this week.
create or replace function private.send_army(p_user uuid, p_camp bigint, p_units jsonb, p_request_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  s record;
  v_rules jsonb := private.economy_rules();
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
    if v_rules -> 'units' -> u.key is null or jsonb_typeof(u.value) <> 'number'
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
    v_attack := v_attack + u.n * (v_rules -> 'units' -> u.key ->> 'attack')::numeric;
    v_speed := least(coalesce(v_speed, (s.unit_speed_kmh ->> u.key)::numeric), (s.unit_speed_kmh ->> u.key)::numeric);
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

-- As in 20261205090000_heroes.sql, but scouts find today's lairs.
create or replace function private.settle_scouts(p_user uuid, p_at timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  s record;
  m public.scout_missions;
  v_home extensions.geometry;
  v_level int;
  v_day date;
  v_lost boolean;
  v_camps jsonb;
  v_mines jsonb;
  v_gold numeric;
  v_crystal numeric;
begin
  perform private.ensure_economy(p_user);
  select * into s from private.scout_settings();
  v_home := private.home_point(p_user);
  v_level := greatest(private.building_level(p_user, 'watchtower'), 1);

  for m in
    select * from public.scout_missions
    where user_id = p_user and returned_at is null and return_at <= p_at
    order by return_at
  loop
    v_lost := private.unit_hash(m.request_id::text || ':lost') < s.lost_chance and private.hero(p_user) is distinct from 'seer';
    v_camps := '[]'::jsonb;
    v_mines := '[]'::jsonb;
    v_gold := 0;
    v_crystal := 0;
    if not v_lost and v_home is not null then
      perform private.ensure_camps(p_user, m.return_at);
      v_day := private.game_day(m.return_at, private.player_time_zone(p_user));
      with found as (
        update public.mist_camps c
        set scouted_at = coalesce(c.scouted_at, m.return_at)
        where c.user_id = p_user and c.day = v_day
          and private.in_wedge(v_home, extensions.st_transform(c.geom, 3857), m.direction, m.range_m)
        returning c.id, c.kind, c.tier, c.distance_m
      )
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'tier', tier, 'distanceM', distance_m) order by tier), '[]'::jsonb)
      into v_camps from found;

      select coalesce(jsonb_agg(x.j order by x.d), '[]'::jsonb) into v_mines
      from (
        select jsonb_build_object('subtype', st.subtype, 'name', st.name, 'distanceM', round(st.d::numeric)) as j, st.d
        from (
          select si.subtype, si.name,
            extensions.st_distance(v_home, extensions.st_transform(si.geom, 3857)) / private.mercator_scale(extensions.st_y(v_home)) as d
          from public.sites si
          where si.kind = 'mine'
            and si.geom operator(extensions.&&) extensions.st_transform(
              extensions.st_expand(v_home, m.range_m * private.mercator_scale(extensions.st_y(v_home))), 4326)
            and private.in_wedge(v_home, extensions.st_transform(si.geom, 3857), m.direction, m.range_m)
          order by 3
          limit s.max_mines
        ) st
      ) x;

      v_gold := round((s.find_gold_min + (s.find_gold_max - s.find_gold_min) * private.unit_hash(m.request_id::text || ':gold')::numeric)
        * (1 + s.find_level_growth * (v_level - 1)), -1);
      v_crystal := case when private.unit_hash(m.request_id::text || ':crystal') < s.crystal_chance then 1 else 0 end;
      perform private.credit(p_user, 'scout', m.id::text, v_gold, 0, 0, v_crystal, 0, 0,
        jsonb_build_object('direction', m.direction));
    end if;

    update public.scout_missions
    set returned_at = m.return_at,
      result = jsonb_build_object('lost', v_lost, 'camps', v_camps, 'mines', v_mines,
        'found', case when v_lost then null else jsonb_build_object('gold', v_gold, 'crystal', v_crystal) end)
    where id = m.id;
  end loop;
end;
$$;

-- As in 20261205090000_heroes.sql, except where marked: today's lairs, each
-- with what it could hide (possible) at the Watchtower's level, and its
-- scenario once a fight revealed it. Defense and loot are the true ones only
-- once revealed; until then the highest Defense and the tier's own loot.
create or replace function private.army_json(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with s as (
    select * from private.camp_settings()
  ),
  rs as (
    select * from private.reclaim_settings()
  ),
  w as (
    select private.game_day(p_at, private.player_time_zone(p_user)) as day,
      private.building_level(p_user, 'watchtower') as tower
  ),
  sight as (
    select case when t.level > 0
      then coalesce((private.economy_rules() -> 'buildings' -> 'watchtower' -> 'levels' -> (t.level - 1) -> 'effects' ->> 'mistSightM')::numeric, 0)
      else 0 end + private.hero_bonus(p_user, 'sight_m') as m
    from (select private.building_level(p_user, 'watchtower') as level) t
  ),
  shown as (
    select c, w.tower,
      exists (select 1 from public.marches m where m.camp_id = c.id and m.fought_at is not null) as revealed,
      private.lair_possible(c, w.tower) as possible
    from public.mist_camps c, w, sight
    where c.user_id = p_user and c.day = w.day
      and (c.tier = 1 or c.scouted_at is not null or c.defeated_at is not null or c.distance_m <= sight.m
        or exists (select 1 from public.marches m where m.camp_id = c.id))
  )
  select jsonb_build_object(
    'camps', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', (x.c).id, 'tier', (x.c).tier, 'kind', (x.c).kind, 'name', (x.c).name, 'spotKind', (x.c).spot_kind,
          'spotSubtype', (x.c).spot_subtype,
          'lat', extensions.st_y((x.c).geom), 'lng', extensions.st_x((x.c).geom),
          'distanceM', (x.c).distance_m,
          'defense', case when x.revealed then (x.c).defense
            else (select max((p ->> 'defense')::numeric) from jsonb_array_elements(x.possible) p) end,
          'loot', case when x.revealed then (x.c).loot else (x.c).base_loot end,
          'possible', x.possible,
          'scenario', case when x.revealed then (x.c).scenario end,
          'defeated', (x.c).defeated_at is not null,
          'scouted', (x.c).scouted_at is not null,
          'targeted', exists (select 1 from public.marches m where m.camp_id = (x.c).id and m.returned_at is null))
        order by (x.c).tier)
      from shown x), '[]'::jsonb),
    'march', (select private.march_json(m) from public.marches m where m.user_id = p_user
              order by m.departed_at desc, m.id desc limit 1),
    'away', coalesce((select m.units from public.marches m where m.user_id = p_user and m.returned_at is null), '{}'::jsonb),
    'rules', jsonb_build_object(
      'unitSpeedKmh', s.unit_speed_kmh, 'winLossScale', s.win_loss_scale, 'winLossMin', s.win_loss_min,
      'winLossMax', s.win_loss_max, 'defeatLoss', s.defeat_loss, 'neverLost', to_jsonb(s.never_lost),
      'leadRadiusM', greatest(s.lead_radius_m, private.hero_bonus(p_user, 'lead_radius_m')), 'leadBonus', s.lead_bonus,
      'attackBonus', private.hero_bonus(p_user, 'attack'), 'speedBonus', private.hero_bonus(p_user, 'speed'),
      'reclaimRadiusM', rs.radius_m, 'reclaimAttackPerCell', rs.attack_per_cell, 'reclaimLoss', rs.loss_share,
      -- New: the trap's loss and how many possibilities each Watchtower level shows, for the camp card.
      'trapLoss', (select (e ->> 'trapLoss')::numeric
        from jsonb_array_elements((select ls.scenarios from private.lair_settings() ls)) e where e ->> 'id' = 'trap'),
      'lairIntel', (select ls.intel from private.lair_settings() ls),
      'watchtower', private.building_level(p_user, 'watchtower')))
  from s, rs
$$;

revoke all on all functions in schema private from public, anon, authenticated;
