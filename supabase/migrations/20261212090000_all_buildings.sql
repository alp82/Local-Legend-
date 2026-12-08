-- Every building and unit, and mine upgrades (docs/kingdom.md, docs/economy.md#mines).
--
-- 1. All fourteen buildings of the economy sheet can be built, and all five
--    units recruited: Knights at the Stable (level 3), Battlemages at the Mage
--    Guild (level 5), Angels at the Dawn Gate, 1, 2 or 3 a week by its level.
-- 2. The Grail Wonder pays 3,000 gold a day with the Keep tax, adds 25% to
--    what walking harvests (gold, wood, stone, crystal and gems), and no surge
--    can take frontier land while it stands.
-- 3. The Cartographers' Guild adds its newGroundGoldBonus to new ground's gold.
-- 4. Captured mines can be upgraded, one level at a time, with the sheet's
--    mine costs, Keep and Ruler levels, and XP. An upgrade is a construction:
--    it counts toward the day's constructions. A mine pays its own level's
--    output every day.
--
-- What the Stable (bike rides), Mage Guild (spells), Trading Post (trades),
-- Order of the Dawn (beacons) and the Cartographers' wider strip do comes in a
-- later migration; the buildings can be built and levelled now.
--
-- Unit Defense (surge power) changed in the sheet: melee units defend, ranged
-- and magic units don't (Pikeman 6, Archer 3, Knight 40, Battlemage 12,
-- Angel 260). That's in 20261211090001_economy_rules.sql.

set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- 1. Every building and unit
-- ---------------------------------------------------------------------------

-- As in 20261203100000_watchtower_tavern.sql, except every building and unit.
create or replace function private.kingdom_settings(
  out plots text[],              -- Buildings on the kingdom screen. Only these can be built.
  out recruitable_units text[],  -- Units players can recruit.
  out max_recruit_per_request int -- Input guard, not a game rule.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select array['keep', 'treasury', 'walls', 'barracks', 'archeryRange', 'watchtower', 'tavern',
               'stable', 'mageGuild', 'tradingPost', 'cartographersGuild', 'orderOfTheDawn', 'dawnGate', 'grailWonder'],
         array['pikeman', 'archer', 'knight', 'battlemage', 'angel'],
         1000
$$;

-- As in 20261115170000_kingdom.sql, except a building whose level sets the
-- unit's weekly count itself (the Dawn Gate's angelsPerWeek) uses that count.
create or replace function private.weekly_recruits(p_user uuid, p_unit text, p_week date)
returns int
language sql
stable
set search_path = ''
as $$
  with u as (
    select private.economy_rules() -> 'units' -> p_unit as unit
  ),
  lvl as (
    select coalesce(
      (select max(a.level) from public.kingdom_actions a
        where a.user_id = p_user and a.kind = 'build' and a.building = u.unit ->> 'building'
          and a.game_day < p_week),
      (select a.level from public.kingdom_actions a
        where a.user_id = p_user and a.kind = 'build' and a.building = u.unit ->> 'building'
          and a.game_day >= p_week and a.game_day < p_week + 7
        order by a.game_day, a.id limit 1),
      (private.economy_rules() -> 'buildings' -> (u.unit ->> 'building') ->> 'startLevel')::int) as level,
      (u.unit ->> 'buildingLevel')::int as unlock,
      (u.unit ->> 'recruitsPerWeek')::numeric as base,
      u.unit ->> 'building' as building
    from u
  )
  select case when level < unlock then 0
    -- New: the Dawn Gate's own count.
    when (private.economy_rules() -> 'buildings' -> building -> 'levels' -> (level - 1) -> 'effects' ->> 'angelsPerWeek') is not null
      then (private.economy_rules() -> 'buildings' -> building -> 'levels' -> (level - 1) -> 'effects' ->> 'angelsPerWeek')::int
    else round(base * (1 + (private.economy_rules() -> 'recruitment' ->> 'barracksBonusPerLevel')::numeric
      * (level - unlock)))::int
  end
  from lvl
$$;

-- ---------------------------------------------------------------------------
-- 2. The Grail Wonder
-- ---------------------------------------------------------------------------

-- The sheet describes the Grail Wonder's effects in words only; these are its numbers.
create function private.grail_settings(
  out gold_per_day numeric,  -- The sheet: "+3,000 gold a day"...
  out harvest_bonus numeric  -- ..."+25% walking harvest" (and "frontier can never be lost", in surge_numbers).
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 3000, 0.25
$$;

comment on function private.grail_settings() is 'The Grail Wonder''s effects, from the economy sheet''s description.';

create function private.has_grail(p_user uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.building_level(p_user, 'grailWonder') >= 1
$$;

-- As in 20261211090000_balance_pass.sql, except the Grail's gold.
create or replace function private.settle_keep_tax(p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v public.player_economy := private.ensure_economy(p_user);
  v_level int := private.keep_level(p_user);
  v_today date := private.game_day(p_at, v.time_zone);
  v_owed int;
  v_days int;
  v_per_day numeric;
  v_grail numeric;
begin
  -- The mines' daily output, and the weekly distance goals.
  perform private.settle_mine_output(p_user, p_at);
  perform private.settle_weekly_goals(p_user, p_at);

  v_owed := case when v.keep_tax_paid_through is null then 1
                 else greatest(0, v_today - v.keep_tax_paid_through) end;
  v_days := least(v_owed, (select p.keep_tax_max_days from private.economy_placeholders() p));
  if v_days = 0 then
    return jsonb_build_object('days', 0, 'gold', 0);
  end if;
  v_per_day := (private.economy_rules() -> 'buildings' -> 'keep' -> 'levels' -> (v_level - 1) -> 'effects' ->> 'goldTaxPerDay')::numeric;
  v_per_day := round(v_per_day * (1 + private.hero_bonus(p_user, 'tax')));
  -- New: the Grail Wonder's gold, with the tax.
  v_grail := case when private.has_grail(p_user) then (select g.gold_per_day from private.grail_settings() g) else 0 end;
  v_per_day := v_per_day + v_grail;
  update public.player_economy set keep_tax_paid_through = v_today where user_id = p_user;
  perform private.credit(p_user, 'keep_tax', v_today::text, v_days * v_per_day, 0, 0, 0, 0, 0,
    jsonb_build_object('days', v_days, 'owedDays', v_owed, 'keepLevel', v_level, 'perDay', v_per_day)
      || case when v_grail > 0 then jsonb_build_object('grailPerDay', v_grail) else '{}'::jsonb end);
  return jsonb_build_object('days', v_days, 'gold', v_days * v_per_day);
end;
$$;

-- As in 20261205090000_heroes.sql, except the Grail Wonder keeps the frontier.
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
  select coalesce(sum(g.count * (v_rules -> 'units' -> g.unit ->> 'power')::numeric), 0) into v_power
  from public.player_garrison g where g.user_id = p_user;
  v_bonus := case when v_tower > 0
    then coalesce((v_rules -> 'buildings' -> 'watchtower' -> 'levels' -> (v_tower - 1) -> 'effects' ->> 'defenseBonus')::numeric, 0)
    else 0 end;
  v_defense := round((v_walls_def + v_power) * (1 + v_bonus) * (1 + private.hero_bonus(p_user, 'defense')), 2);

  v_held := v_defense >= v_strength;
  if not v_held then
    v_share := least((v_mist ->> 'maxLandLossPerWeek')::numeric,
      (v_mist ->> 'landLossScale')::numeric * (v_strength - v_defense) / v_strength);
    -- New: with the Grail Wonder, frontier land can never be lost.
    v_cells_lost := case when private.has_grail(p_user) then 0 else floor(v_share * l.frontier_cells)::int end;
  end if;

  select coalesce(jsonb_object_agg(g.unit, floor(g.count *
      case when v_held then (v_mist -> 'garrisonLoss' ->> 'held')::numeric
           else (v_mist -> 'garrisonLoss' ->> 'brokeThrough')::numeric
             * case when g.unit = any (s.stand_firm_units) then s.stand_firm_factor else 1 end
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
-- 3. Walking: the Cartographers' Guild and the Grail Wonder
-- ---------------------------------------------------------------------------

-- As in 20261205090000_heroes.sql, except the Cartographers' Guild's new-ground
-- gold and the Grail Wonder's harvest bonus.
create or replace function private.pay_walk(p_user uuid, p_ref text, p_new jsonb, p_usual jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_rules jsonb := private.economy_rules();
  v_walk jsonb := v_rules -> 'walking';
  v_xp jsonb := v_rules -> 'xp';
  v public.player_economy := private.ensure_economy(p_user);
  v_level_before int := private.ruler_level(v.ruler_xp);
  -- New: the Grail Wonder's harvest, and the Cartographers' Guild's new-ground gold.
  v_harvest numeric := 1 + case when private.has_grail(p_user)
    then (select g.harvest_bonus from private.grail_settings() g) else 0 end;
  v_carto int := private.building_level(p_user, 'cartographersGuild');
  v_new_gold numeric := 1 + case when v_carto > 0
    then coalesce((v_rules -> 'buildings' -> 'cartographersGuild' -> 'levels' -> (v_carto - 1) -> 'effects' ->> 'newGroundGoldBonus')::numeric, 0)
    else 0 end;
  v_reset interval := make_interval(hours => (v_rules ->> 'dailyResetHour')::int);
  v_names jsonb;
  v_n bigint;   -- cells per side of the world at the claim zoom
  v_k int;      -- claim zoom - terrain area zoom
  v_g bigint;   -- cells per side of a terrain area
  v_an bigint;  -- areas per side of the world
  v_pieces jsonb;
  t record;
begin
  select jsonb_object_agg(c ->> 'code', c ->> 'terrain') into v_names
  from jsonb_array_elements(private.terrain_classes() -> 'classes') c;
  select (2 ^ c.cell_zoom)::bigint, c.cell_zoom - tr.area_zoom, (2 ^ (c.cell_zoom - tr.area_zoom))::bigint,
    (2 ^ tr.area_zoom)::bigint
  into v_n, v_k, v_g, v_an
  from private.claim_rules() c, private.terrain_rules() tr;

  -- One row per piece of walking, with its day, terrain, and pay. Rules are
  -- read into variables first: calling a rule function per row would parse
  -- the rules JSON once per row.
  with c as (
    select private.cell_size_3857() as s, v_n as n, r.claim_radius_m + private.hero_bonus(p_user, 'strip_m') as radius
    from private.claim_rules() r
  ),
  raw as (
    select 'new'::text as kind, n.cell, n.t,
      -- Ground area of the cell / strip width. Mercator scale at latitude L is 1 / cos(L) = cosh(y / R).
      round(((c.s / cosh((20037508.342789244 - ((n.cell % c.n) + 0.5) * c.s) / 6378137.0)) ^ 2
        / (2 * c.radius) / 1000)::numeric, 6) as km
    from jsonb_to_recordset(p_new) as n (cell bigint, t timestamptz), c
    union all
    select 'usual', u.cell, u.t1, round((u.m / 1000)::numeric, 6)
    from jsonb_to_recordset(p_usual) as u (cell bigint, t1 timestamptz, m float8)
  ),
  slotted as (
    -- Same as private.game_day and private.terrain_slot, inlined.
    select p.*, ((p.t at time zone v.time_zone) - v_reset)::date as day,
      ((p.cell / v_n) >> v_k) * v_an + ((p.cell % v_n) >> v_k) as area,
      (((p.cell % v_n) & (v_g - 1)) * v_g + ((p.cell / v_n) & (v_g - 1)) + 1)::int as pos
    from raw p
  ),
  placed as (
    select p.*, ta.grid is not null as terrain_known, v_names ->> substr(ta.grid, p.pos, 1) as terrain
    from slotted p
    left join public.terrain_areas ta on ta.area = p.area
  ),
  running as (
    select p.*,
      coalesce(case p.kind when 'usual' then d.usual_km else d.new_ground_km end, 0)
        + sum(p.km) over (partition by p.day, p.kind order by p.t, p.cell) as km_after,
      coalesce(d.usual_xp, 0) as day_usual_xp
    from placed p
    left join public.economy_days d on d.user_id = p_user and d.game_day = p.day
  ),
  capped as (
    select r.*,
      case r.kind
        when 'usual' then least((v_walk -> 'usualRoutes' ->> 'dailyCapKm')::numeric, r.km_after)
                        - least((v_walk -> 'usualRoutes' ->> 'dailyCapKm')::numeric, r.km_after - r.km)
        else r.km end as pay_km
    from running r
  ),
  usual_xp as (
    select c.*,
      case c.kind when 'usual' then
        c.day_usual_xp + sum(c.pay_km * (v_xp -> 'usualRoutes' ->> 'perKm')::numeric)
          over (partition by c.day, c.kind order by c.t, c.cell)
      end as usual_xp_after
    from capped c
  ),
  priced as (
    select u.*,
      case u.kind
        when 'usual' then
          least((v_xp -> 'usualRoutes' ->> 'dailyCap')::numeric, u.usual_xp_after)
          - least((v_xp -> 'usualRoutes' ->> 'dailyCap')::numeric,
                  u.usual_xp_after - u.pay_km * (v_xp -> 'usualRoutes' ->> 'perKm')::numeric)
        else private.new_ground_xp_upto(u.km_after, v_xp -> 'newGround' -> 'bands')
           - private.new_ground_xp_upto(u.km_after - u.km, v_xp -> 'newGround' -> 'bands')
      end as xp,
      u.pay_km * (v_walk -> (case u.kind when 'usual' then 'usualRoutes' else 'newGround' end) ->> 'goldPerKm')::numeric
        * (case u.kind when 'usual' then 1 else v_new_gold end) * v_harvest as gold, -- Changed: the bonuses.
      coalesce(v_walk -> (case u.kind when 'usual' then 'usualRoutes' else 'newGround' end)
        -> 'perKmByTerrain' -> u.terrain, '{}'::jsonb) as rates
    from usual_xp u
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', kind, 'day', day, 'area', area, 'pos', pos, 'known', terrain_known, 'terrain', terrain,
    'km', km, 'payKm', pay_km, 'xp', xp, 'gold', gold,
    -- Changed: the Grail Wonder's harvest bonus.
    'wood', case when terrain_known then pay_km * coalesce((rates ->> 'wood')::numeric, 0) * v_harvest else 0 end,
    'stone', case when terrain_known then pay_km * coalesce((rates ->> 'stone')::numeric, 0) * v_harvest else 0 end,
    'crystal', case when terrain_known then pay_km * coalesce((rates ->> 'crystal')::numeric, 0) * v_harvest else 0 end,
    'gems', case when terrain_known then pay_km * coalesce((rates ->> 'gems')::numeric, 0) * v_harvest else 0 end
  )), '[]'::jsonb)
  into v_pieces
  from priced;

  -- Day totals, for the caps and bands of later walks.
  insert into public.economy_days as d (user_id, game_day, usual_km, usual_paid_km, usual_xp, new_ground_km, new_ground_xp)
  select p_user, x.day,
    coalesce(sum(x.km) filter (where x.kind = 'usual'), 0),
    coalesce(sum(x."payKm") filter (where x.kind = 'usual'), 0),
    coalesce(sum(x.xp) filter (where x.kind = 'usual'), 0),
    coalesce(sum(x.km) filter (where x.kind = 'new'), 0),
    coalesce(sum(x.xp) filter (where x.kind = 'new'), 0)
  from jsonb_to_recordset(v_pieces) as x (kind text, day date, km numeric, "payKm" numeric, xp numeric)
  group by x.day
  on conflict (user_id, game_day) do update
  set usual_km = d.usual_km + excluded.usual_km,
    usual_paid_km = d.usual_paid_km + excluded.usual_paid_km,
    usual_xp = d.usual_xp + excluded.usual_xp,
    new_ground_km = d.new_ground_km + excluded.new_ground_km,
    new_ground_xp = d.new_ground_xp + excluded.new_ground_xp;

  -- Terrain resources for cells whose terrain isn't known yet.
  insert into public.terrain_pending as tp (user_id, area, pos, game_day, kind, km)
  select p_user, x.area, x.pos, x.day, x.kind, sum(x."payKm")
  from jsonb_to_recordset(v_pieces) as x (kind text, day date, area bigint, pos int, known boolean, "payKm" numeric)
  where not x.known and x."payKm" > 0
  group by x.area, x.pos, x.day, x.kind
  on conflict (user_id, area, pos, game_day, kind) do update set km = tp.km + excluded.km;

  select
    coalesce(sum(x.gold), 0) as gold, coalesce(sum(x.wood), 0) as wood, coalesce(sum(x.stone), 0) as stone,
    coalesce(sum(x.crystal), 0) as crystal, coalesce(sum(x.gems), 0) as gems, coalesce(sum(x.xp), 0) as xp,
    coalesce(sum(x.km) filter (where x.kind = 'new'), 0) as new_km,
    coalesce(sum(x.km) filter (where x.kind = 'usual'), 0) as usual_km,
    coalesce(sum(x."payKm") filter (where x.kind = 'usual'), 0) as usual_paid_km,
    coalesce(sum(x."payKm") filter (where not x.known), 0) as pending_km
  into t
  from jsonb_to_recordset(v_pieces) as x (kind text, known boolean, km numeric, "payKm" numeric, xp numeric,
    gold numeric, wood numeric, stone numeric, crystal numeric, gems numeric);

  perform private.credit(p_user, 'walk', p_ref, t.gold, t.wood, t.stone, t.crystal, t.gems, t.xp,
    jsonb_build_object('newGroundKm', t.new_km, 'usualKm', t.usual_km, 'usualPaidKm', t.usual_paid_km,
      'pendingTerrainKm', t.pending_km));

  return jsonb_build_object(
    'gold', t.gold, 'wood', t.wood, 'stone', t.stone, 'crystal', t.crystal, 'gems', t.gems, 'xp', t.xp,
    'newGroundKm', t.new_km, 'usualKm', t.usual_km, 'usualPaidKm', t.usual_paid_km,
    'pendingTerrainKm', t.pending_km,
    'rulerLevel', private.ruler_level(v.ruler_xp + t.xp),
    'levelUp', private.ruler_level(v.ruler_xp + t.xp) > v_level_before);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Mine upgrades
-- ---------------------------------------------------------------------------

-- A mine's level for one player. No row: level 1, what capturing it gives.
-- Not tied to the sites table, which is rebuilt when an area is fetched again.
-- A mine whose land a surge takes keeps its level for when it's taken back.
create table public.player_mines (
  user_id uuid not null references auth.users (id) on delete cascade,
  site_id text not null,
  level int not null check (level >= 2),
  updated_at timestamptz not null default now(),
  primary key (user_id, site_id)
);

comment on table public.player_mines is
  'Upgraded mines: the level of a mine site for one player. No row is level 1. Written only by upgrade_mine; owner-readable.';

revoke all on table public.player_mines from anon, authenticated;
grant select on table public.player_mines to authenticated;
alter table public.player_mines enable row level security;
create policy "Players can read their own mines" on public.player_mines
for select to authenticated using ((select auth.uid()) = user_id);

-- The rules' mine id for a site subtype, or null.
create function private.mine_id(p_subtype text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case p_subtype when 'sawmill' then 'sawmill' when 'quarry' then 'quarry' when 'gold_mine' then 'goldMine' end
$$;

create function private.mine_level(p_user uuid, p_site text)
returns int
language sql
stable
set search_path = ''
as $$
  select coalesce((select m.level from public.player_mines m where m.user_id = p_user and m.site_id = p_site), 1)
$$;

-- A mine of this site subtype at a level: {produces, perDay}.
create function private.mine_output(p_subtype text, p_level int)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('produces', r ->> 'produces',
    'perDay', (r -> 'levels' -> (least(greatest(p_level, 1), jsonb_array_length(r -> 'levels')) - 1) ->> 'outputPerDay')::numeric)
  from (select private.economy_rules() -> 'mines' -> 'types' -> private.mine_id(p_subtype) as r) x
  where r is not null
$$;

comment on function private.mine_output(text, int) is 'A mine''s daily output at a level, by site subtype: {produces, perDay}.';

-- As in 20261209090000_mines_produce.sql, except each mine pays its own level's output.
create or replace function private.settle_mine_output(p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v public.player_economy := private.ensure_economy(p_user);
  v_today date;
  v_from date;
  v_max int := (select p.keep_tax_max_days from private.economy_placeholders() p);
  r record;
  v_days int;
  v_mines int := 0;
  v_gold numeric := 0;
  v_wood numeric := 0;
  v_stone numeric := 0;
begin
  -- One payer at a time.
  select * into v from public.player_economy where user_id = p_user for update;
  v_today := private.game_day(p_at, v.time_zone);
  v_from := coalesce(v.mines_paid_through, v_today - 1);
  if v_from >= v_today then
    return jsonb_build_object('days', 0, 'mines', 0, 'gold', 0, 'wood', 0, 'stone', 0);
  end if;
  for r in
    -- Changed: the mine's level.
    select private.mine_output(si.subtype, coalesce(pm.level, 1)) as o,
      private.game_day(cc.first_claimed_at, v.time_zone) as captured
    from public.claimed_cells cc
    join public.sites si on si.cell = cc.cell and si.kind = 'mine'
    left join public.player_mines pm on pm.user_id = p_user and pm.site_id = si.id
    where cc.user_id = p_user
  loop
    continue when r.o is null;
    -- The days after the last payment and after the capture, up to today.
    v_days := least(v_max, v_today - greatest(v_from, r.captured));
    continue when v_days <= 0;
    v_mines := v_mines + 1;
    case r.o ->> 'produces'
      when 'gold' then v_gold := v_gold + v_days * (r.o ->> 'perDay')::numeric;
      when 'wood' then v_wood := v_wood + v_days * (r.o ->> 'perDay')::numeric;
      when 'stone' then v_stone := v_stone + v_days * (r.o ->> 'perDay')::numeric;
      else null;
    end case;
  end loop;
  update public.player_economy set mines_paid_through = v_today where user_id = p_user;
  perform private.credit(p_user, 'mine_output', v_today::text, v_gold, v_wood, v_stone, 0, 0, 0,
    jsonb_build_object('mines', v_mines, 'from', v_from, 'through', v_today));
  return jsonb_build_object('days', v_today - v_from, 'mines', v_mines, 'gold', v_gold, 'wood', v_wood, 'stone', v_stone);
end;
$$;

-- Whether a construction is open today: {open, buildsToday, buildsPerDay, nextBuildAt}.
create function private.construction_open(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with t as (
    select * from private.kingdom_today(p_user, p_at)
  ),
  b as (
    select count(*)::int as n, max(a.game_day) as last_day
    from public.kingdom_actions a, t
    where a.user_id = p_user and a.kind = 'build' and a.game_day >= t.today
  ),
  d as (
    select private.builds_per_day(p_user, t.today) as n from t
  )
  select jsonb_build_object('open', b.n < d.n, 'buildsToday', b.n, 'buildsPerDay', d.n,
    'nextBuildAt', case when b.n >= d.n then private.game_day_start(b.last_day + 1, e.time_zone) end)
  from b, d, public.player_economy e
  where e.user_id = p_user
$$;

-- What a mine's card needs: {siteId, mine, owned, level, maxLevel, keepLevel, construction}.
create function private.mine_json(p_user uuid, p_site text, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'siteId', si.id,
    'mine', private.mine_id(si.subtype),
    'owned', exists (select 1 from public.claimed_cells cc where cc.user_id = p_user and cc.cell = si.cell),
    'level', private.mine_level(p_user, si.id),
    'maxLevel', jsonb_array_length(private.economy_rules() -> 'mines' -> 'types' -> private.mine_id(si.subtype) -> 'levels'),
    'keepLevel', private.keep_level(p_user),
    'construction', private.construction_open(p_user, p_at))
  from public.sites si
  where si.id = p_site and si.kind = 'mine' and private.mine_id(si.subtype) is not null
$$;

-- Upgrades a mine on the player's land by one level, the way private.build
-- builds a building: the sheet's cost (less wood and stone for the Builder),
-- the mines' Ruler level and the level's Keep and Ruler levels, the day's
-- constructions, and the level's XP. Keyed by the app's request id.
create function private.upgrade_mine(p_user uuid, p_site text, p_level int, p_request_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_rules jsonb := private.economy_rules();
  v public.player_economy;
  v_prior jsonb;
  si public.sites;
  v_mine text;
  v_def jsonb;
  v_current int;
  v_target int;
  v_lvl jsonb;
  v_cost jsonb;
  v_ruler int;
  v_need_ruler int;
  v_keep int;
  t record;
  v_builds int;
  v_last_day date;
  v_missing jsonb;
  v_xp numeric;
  v_result jsonb;
begin
  if p_request_id is null then
    raise exception 'request id is required' using errcode = '22023';
  end if;
  select * into si from public.sites s where s.id = p_site and s.kind = 'mine';
  v_mine := private.mine_id(si.subtype);
  if si.id is null or v_mine is null then
    raise exception 'unknown mine %', p_site using errcode = '22023';
  end if;
  v_def := v_rules -> 'mines' -> 'types' -> v_mine;

  v := private.ensure_economy(p_user);
  select a.result into v_prior from public.kingdom_actions a where a.user_id = p_user and a.request_id = p_request_id;
  if found then
    return v_prior || jsonb_build_object('duplicate', true);
  end if;

  v_current := private.mine_level(p_user, p_site);
  if not exists (select 1 from public.claimed_cells cc where cc.user_id = p_user and cc.cell = si.cell) then
    return jsonb_build_object('ok', false, 'reason', 'not_owned', 'siteId', p_site, 'mine', v_mine, 'level', v_current);
  end if;

  -- Pay what the mines made so far at their levels then, and the missed Keep tax.
  perform private.settle_keep_tax(p_user, p_at);
  select * into v from public.player_economy where user_id = p_user;

  v_target := v_current + 1;
  if p_level is not null and p_level <> v_target then
    return jsonb_build_object('ok', false,
      'reason', case when p_level <= v_current then 'already_built' else 'not_next_level' end,
      'siteId', p_site, 'mine', v_mine, 'level', v_current);
  end if;
  if v_target > jsonb_array_length(v_def -> 'levels') then
    return jsonb_build_object('ok', false, 'reason', 'max_level', 'siteId', p_site, 'mine', v_mine, 'level', v_current);
  end if;

  v_lvl := v_def -> 'levels' -> (v_target - 1);
  v_cost := private.hero_cost(p_user, v_lvl -> 'cost');
  v_ruler := private.ruler_level(v.ruler_xp);
  v_need_ruler := greatest((v_rules -> 'mines' ->> 'unlockRulerLevel')::int, coalesce((v_lvl ->> 'requiredRulerLevel')::int, 1));
  if v_ruler < v_need_ruler then
    return jsonb_build_object('ok', false, 'reason', 'ruler_level', 'siteId', p_site, 'mine', v_mine, 'level', v_target,
      'required', v_need_ruler, 'current', v_ruler);
  end if;
  v_keep := private.keep_level(p_user);
  if v_lvl ->> 'requiredKeepLevel' is not null and v_keep < (v_lvl ->> 'requiredKeepLevel')::int then
    return jsonb_build_object('ok', false, 'reason', 'keep_level', 'siteId', p_site, 'mine', v_mine, 'level', v_target,
      'required', (v_lvl ->> 'requiredKeepLevel')::int, 'current', v_keep);
  end if;

  select * into t from private.kingdom_today(p_user, p_at);
  select count(*), max(a.game_day) into v_builds, v_last_day
  from public.kingdom_actions a
  where a.user_id = p_user and a.kind = 'build' and a.game_day >= t.today;
  if v_builds >= private.builds_per_day(p_user, t.today) then
    return jsonb_build_object('ok', false, 'reason', 'daily_limit', 'siteId', p_site, 'mine', v_mine, 'level', v_target,
      'nextBuildAt', private.game_day_start(v_last_day + 1, v.time_zone));
  end if;

  v_missing := private.missing(v, v_cost);
  if v_missing is not null then
    return jsonb_build_object('ok', false, 'reason', 'not_enough', 'siteId', p_site, 'mine', v_mine, 'level', v_target,
      'missing', v_missing);
  end if;

  v_xp := (v_lvl ->> 'constructionXp')::numeric;
  perform private.credit(p_user, 'build', p_request_id::text,
    -coalesce((v_cost ->> 'gold')::numeric, 0), -coalesce((v_cost ->> 'wood')::numeric, 0),
    -coalesce((v_cost ->> 'stone')::numeric, 0), -coalesce((v_cost ->> 'crystal')::numeric, 0),
    -coalesce((v_cost ->> 'gems')::numeric, 0), v_xp,
    jsonb_build_object('mine', v_mine, 'siteId', p_site, 'level', v_target));

  insert into public.player_mines as m (user_id, site_id, level, updated_at)
  values (p_user, p_site, v_target, p_at)
  on conflict (user_id, site_id) do update set level = excluded.level, updated_at = excluded.updated_at;

  v_result := jsonb_build_object('ok', true, 'duplicate', false, 'siteId', p_site, 'mine', v_mine, 'level', v_target,
    'cost', v_cost, 'xp', v_xp, 'outputPerDay', (v_lvl ->> 'outputPerDay')::numeric,
    'rulerLevel', private.ruler_level(v.ruler_xp + v_xp),
    'levelUp', private.ruler_level(v.ruler_xp + v_xp) > v_ruler);

  -- A construction like any other: it counts toward the day's constructions.
  insert into public.kingdom_actions (user_id, request_id, kind, game_day, building, level, result, created_at)
  values (p_user, p_request_id, 'build', t.today, v_mine, v_target, v_result, p_at);

  return v_result;
end;
$$;

comment on function private.upgrade_mine(uuid, text, int, uuid, timestamptz) is
  'Upgrades a mine on the player''s land one level: cost, Ruler and Keep levels, the day''s constructions, XP.';

create function public.get_mine(p_site text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  perform private.ensure_economy(v_user);
  return private.mine_json(v_user, p_site, now());
end;
$$;

comment on function public.get_mine(text) is
  'A mine site for the caller: {siteId, mine, owned, level, maxLevel, keepLevel, construction}, or null for an unknown mine.';

create function public.upgrade_mine(p_site text, p_level int, p_request_id uuid)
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
  v_result := private.upgrade_mine(v_user, p_site, p_level, p_request_id, now());
  return v_result || jsonb_build_object('economy', private.economy_json(v_user, now()),
    'mineState', private.mine_json(v_user, p_site, now()));
end;
$$;

comment on function public.upgrade_mine(text, int, uuid) is
  'Upgrades one of the caller''s mines a level. Returns the result, the economy, and the mine.';

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.get_mine(text) from public, anon;
revoke all on function public.upgrade_mine(text, int, uuid) from public, anon;
grant execute on function public.get_mine(text) to authenticated;
grant execute on function public.upgrade_mine(text, int, uuid) to authenticated;
