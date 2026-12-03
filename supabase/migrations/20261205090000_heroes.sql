-- Heroes: the Ruler the player picks, and their name (docs/heroes.md).
--
-- At the start the player picks one of 8 heroes and writes their Ruler's name.
-- In the game they're "<name> the <hero's title>": Anna the Wayfinder. Names
-- don't have to be unique: on a leaderboard the hero's portrait and title tell
-- two Annas apart. The hero can be changed once a season; the name any time.
--
-- Each hero has one ability, applied by the server where the game computes it:
--   wayfinder   walks claim a 5 m wider strip on each side (35 m, not 30).
--               Walking pay and the surge measure km with the same width, so
--               the hero pays per km walked, like everyone, on more land.
--   treasurer   the Keep's gold tax is 15% higher.
--   warden      defense against the surge is 10% higher.
--   warlord     raids hit 10% harder, and lead the charge from 200 m.
--   pathfinder  2 more detour offers a day.
--   builder     buildings cost 10% less wood and stone.
--   seer        sees 500 m further into the Mist (camps there show), and
--               scouts are never lost.
--   rider       armies and scouts travel 30% faster.
-- Before picking a hero, a player has none of these.

set lock_timeout = '3s';

create table public.player_rulers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  hero text not null check (hero in ('wayfinder', 'treasurer', 'warden', 'warlord', 'pathfinder', 'builder', 'seer', 'rider')),
  name text not null check (char_length(name) between 2 and 20),
  chosen_at timestamptz not null default now(),
  hero_changed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.player_rulers is
  'The hero each player picked and their Ruler''s name. Written only by set_ruler; owner-readable.';

revoke all on table public.player_rulers from anon, authenticated;
grant select on table public.player_rulers to authenticated;
alter table public.player_rulers enable row level security;
create policy "Players can read their own ruler" on public.player_rulers
for select to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Heroes and their abilities
-- ---------------------------------------------------------------------------

-- Each hero's title and ability values. Keys: strip_m (walking strip, m a
-- side), tax, defense, attack (shares), lead_radius_m, offers (a day),
-- materials (share off wood and stone), sight_m, speed (share).
create function private.hero_settings()
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $$
  select '{
    "wayfinder":  {"title": "Wayfinder",  "strip_m": 5},
    "treasurer":  {"title": "Treasurer",  "tax": 0.15},
    "warden":     {"title": "Warden",     "defense": 0.10},
    "warlord":    {"title": "Warlord",    "attack": 0.10, "lead_radius_m": 200},
    "pathfinder": {"title": "Pathfinder", "offers": 2},
    "builder":    {"title": "Builder",    "materials": 0.10},
    "seer":       {"title": "Seer",       "sight_m": 500},
    "rider":      {"title": "Rider",      "speed": 0.30}
  }'::jsonb
$$;

comment on function private.hero_settings() is 'Heroes'' titles and ability values: placeholders until the economy sheet has them (docs/heroes.md).';

-- The player's hero, or null before they pick one.
create function private.hero(p_user uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select r.hero from public.player_rulers r where r.user_id = p_user
$$;

-- The player's hero's value for an ability key, or 0.
create function private.hero_bonus(p_user uuid, p_key text)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce((private.hero_settings() -> private.hero(p_user) ->> p_key)::numeric, 0)
$$;

-- A building cost after the player's hero: the Builder pays less wood and stone (rounded).
create function private.hero_cost(p_user uuid, p_cost jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case when d.k = 0 then p_cost
    else p_cost || jsonb_build_object(
      'wood', round((p_cost ->> 'wood')::numeric * (1 - d.k)),
      'stone', round((p_cost ->> 'stone')::numeric * (1 - d.k))) end
  from (select private.hero_bonus(p_user, 'materials') as k) d
$$;

-- {hero, title, name, canChangeHero, nextHeroChangeOn} or null before the pick.
-- The hero can be changed once a season (a season is 9 game weeks).
create function private.ruler_json(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with t as (
    select private.game_week(private.game_day(p_at, private.player_time_zone(p_user))) as week
  )
  select jsonb_build_object(
    'hero', r.hero,
    'title', private.hero_settings() -> r.hero ->> 'title',
    'name', r.name,
    'canChangeHero', (private.season_of(private.game_week(private.game_day(r.hero_changed_at, private.player_time_zone(p_user))))).season
      < (private.season_of(t.week)).season,
    'nextHeroChangeOn', (select s.starts_on + 63 from private.season_of(t.week) s))
  from public.player_rulers r, t
  where r.user_id = p_user
$$;

-- Picks the player's hero and names their Ruler at p_at. The name is trimmed,
-- runs of spaces become one, and it must be 2 to 20 letters (any script),
-- spaces, apostrophes or hyphens, not starting or ending with the last three. Returns {ok:
-- true, ruler} or {ok: false, reason}: bad_name, or hero_locked (the hero was
-- changed this season, with nextHeroChangeOn). The first pick, and keeping the
-- same hero, are always allowed.
create function private.set_ruler(p_user uuid, p_hero text, p_name text, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_prior public.player_rulers;
begin
  if p_hero is null or private.hero_settings() -> p_hero is null then
    raise exception 'unknown hero %', p_hero using errcode = '22023';
  end if;
  -- Letters in any script: anything but digits, ASCII symbols and control characters, with
  -- spaces, apostrophes and hyphens only inside.
  if char_length(v_name) not between 2 and 20
    or v_name ~ '[][0-9!"#$%&()*+,./:;<=>?@\^_`{|}~[:cntrl:]]'
    or v_name ~ '^[ ''-]|[ ''-]$' then
    return jsonb_build_object('ok', false, 'reason', 'bad_name');
  end if;

  perform private.ensure_economy(p_user);
  select * into v_prior from public.player_rulers where user_id = p_user for update;
  if found and v_prior.hero <> p_hero and not (private.ruler_json(p_user, p_at) ->> 'canChangeHero')::boolean then
    return jsonb_build_object('ok', false, 'reason', 'hero_locked',
      'nextHeroChangeOn', private.ruler_json(p_user, p_at) -> 'nextHeroChangeOn');
  end if;

  insert into public.player_rulers as r (user_id, hero, name, chosen_at, hero_changed_at, updated_at)
  values (p_user, p_hero, v_name, p_at, p_at, p_at)
  on conflict (user_id) do update
  set name = excluded.name, updated_at = excluded.updated_at,
    hero = excluded.hero,
    hero_changed_at = case when r.hero <> excluded.hero then excluded.hero_changed_at else r.hero_changed_at end;

  return jsonb_build_object('ok', true, 'ruler', private.ruler_json(p_user, p_at));
end;
$$;

-- 2 more detour offers a day for the Pathfinder. As in *_detours.sql otherwise.
create or replace function private.detour_offers_per_day(p_user uuid)
returns int
language sql
stable
set search_path = ''
as $$
  select case when l.level > 0
    then (private.economy_rules() -> 'buildings' -> 'watchtower' -> 'levels' -> (l.level - 1) -> 'effects' ->> 'offersPerDay')::int
    else (select offers_without_watchtower from private.detour_rules())
  end + private.hero_bonus(p_user, 'offers')::int
  from (select private.building_level(p_user, 'watchtower') as level) l
$$;

-- ---------------------------------------------------------------------------
-- Where the abilities apply: the latest version of each function, with the
-- hero's change. Generated from the earlier migrations named above each.
-- ---------------------------------------------------------------------------

-- Treasurer: the Keep tax. As in 20261115200000_keep_tax_cap.sql, except where marked.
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
begin
  v_owed := case when v.keep_tax_paid_through is null then 1
                 else greatest(0, v_today - v.keep_tax_paid_through) end;
  v_days := least(v_owed, (select p.keep_tax_max_days from private.economy_placeholders() p));
  if v_days = 0 then
    return jsonb_build_object('days', 0, 'gold', 0);
  end if;
  v_per_day := (private.economy_rules() -> 'buildings' -> 'keep' -> 'levels' -> (v_level - 1) -> 'effects' ->> 'goldTaxPerDay')::numeric;
  v_per_day := round(v_per_day * (1 + private.hero_bonus(p_user, 'tax')));
  update public.player_economy set keep_tax_paid_through = v_today where user_id = p_user;
  perform private.credit(p_user, 'keep_tax', v_today::text, v_days * v_per_day, 0, 0, 0, 0, 0,
    jsonb_build_object('days', v_days, 'owedDays', v_owed, 'keepLevel', v_level, 'perDay', v_per_day));
  return jsonb_build_object('days', v_days, 'gold', v_days * v_per_day);
end;
$$;

-- Warden: surge defense. As in 20261115210000_mist_surge.sql, except where marked.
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
    v_cells_lost := floor(v_share * l.frontier_cells)::int;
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

-- Wayfinder: the surge measures frontier km with the hero's own strip. As in 20261115210000_mist_surge.sql, except where marked.
create or replace function private.surge_land(p_user uuid, p_week date, p_due_at timestamptz)
returns table (cell bigint, kind text, last_visit date, faded boolean, km numeric, first_claimed_at timestamptz)
language sql
stable
set search_path = ''
as $$
  with s as (
    select * from private.surge_settings()
  ),
  k as (
    select private.cell_size_3857() as cs,
      20037508.342789244 as h,
      (2 ^ c.cell_zoom)::bigint as n,
      (2 ^ d.route_zoom)::bigint as rn,
      (2 ^ (c.cell_zoom - d.route_zoom))::bigint as f,
      c.claim_radius_m + private.hero_bonus(p_user, 'strip_m') as radius,
      private.player_time_zone(p_user) as tz,
      (private.economy_rules() -> 'mist' -> 'fadedLand' ->> 'afterDays')::int as fade_days
    from private.claim_rules() c, private.detour_rules() d
  ),
  home as (
    select hc.c as cell
    from k, s,
      lateral (select private.home_cell(p_user) as cell) hm,
      lateral private.cells_near(
        extensions.st_point(-k.h + (hm.cell / k.n + 0.5) * k.cs, k.h - (hm.cell % k.n + 0.5) * k.cs, 3857),
        s.home_radius_m) as hc (c)
    where hm.cell is not null
  ),
  road_tiles as (
    select r.tile
    from public.route_tiles r, s
    where r.user_id = p_user and r.game_day >= p_week - 7 * (s.road_weeks - 1) and r.game_day < p_week + 7
    group by r.tile, s.road_min_weeks
    having count(distinct private.game_week(r.game_day)) >= s.road_min_weeks
  ),
  road_area as (
    select distinct (t.tile / k.rn + dx) * k.rn + (t.tile % k.rn + dy) as tile
    from road_tiles t, k, s,
      generate_series(-s.road_tile_ring, s.road_tile_ring) dx,
      generate_series(-s.road_tile_ring, s.road_tile_ring) dy
  ),
  visit_area as (
    select (v.tile / k.rn + dx) * k.rn + (v.tile % k.rn + dy) as tile, max(v.last_day) as last_day
    from (
      select r.tile, max(r.game_day) as last_day
      from public.route_tiles r
      where r.user_id = p_user and r.game_day < p_week + 7
      group by r.tile
    ) v, k, s,
      generate_series(-s.road_tile_ring, s.road_tile_ring) dx,
      generate_series(-s.road_tile_ring, s.road_tile_ring) dy
    group by 1
  ),
  cells as (
    select c.cell, c.first_claimed_at,
      ((c.cell / k.n) / k.f) * k.rn + (c.cell % k.n) / k.f as tile,
      private.game_day(c.first_claimed_at, k.tz) as claimed_day,
      round(((k.cs / cosh((k.h - ((c.cell % k.n) + 0.5) * k.cs) / 6378137.0)) ^ 2
        / (2 * k.radius) / 1000)::numeric, 6) as km
    from public.claimed_cells c, k
    where c.user_id = p_user and c.first_claimed_at < p_due_at
  )
  select c.cell,
    case when hm.cell is not null then 'home'
         when ra.tile is not null then 'road'
         else 'frontier' end,
    greatest(c.claimed_day, va.last_day),
    (p_week + 6) - greatest(c.claimed_day, va.last_day) >= k.fade_days,
    c.km,
    c.first_claimed_at
  from cells c
  cross join k
  left join home hm on hm.cell = c.cell
  left join road_area ra on ra.tile = c.tile
  left join visit_area va on va.tile = c.tile
$$;

-- Wayfinder: a wider walking strip. As in 20261115233000_gps_accuracy.sql, except where marked.
create or replace function private.claim_settled(
  p_user uuid, p_session text, p_from timestamptz, p_to timestamptz, p_ref text,
  out new_cells int, out reward jsonb, out detours jsonb
)
language plpgsql
set search_path = ''
as $$
declare
  r record;
  dr record;
  v_w interval;
  v_gap interval;
  v_own interval := (select own_land_min_age from private.economy_limits());
  v_reset interval := make_interval(hours => (private.economy_rules() ->> 'dailyResetHour')::int);
  v_tz text;
  v_closed boolean;
  v_last timestamptz;
  v_new jsonb;
  v_usual jsonb;
  v_segments int;
  v_routes int;
  v_offer record;
begin
  new_cells := 0;
  reward := null;
  detours := null;
  select * into r from private.claim_rules();
  select * into dr from private.detour_rules();
  v_w := make_interval(secs => r.vehicle_buffer_s);
  v_gap := make_interval(secs => r.max_gap_s);
  v_tz := coalesce((select e.time_zone from public.player_economy e where e.user_id = p_user), 'UTC');

  select closed_at is not null into v_closed
  from public.walk_sessions
  where user_id = p_user and session_id = p_session;

  select max(recorded_at) into v_last
  from public.walk_points
  where user_id = p_user and session_id = p_session;

  if v_last is null or p_from > p_to then
    return;
  end if;

  with seq as (
    -- Points around the range, so every candidate also sees its next
    -- neighbor: one further than max_gap_s away is a gap whether it's loaded
    -- or not.
    select c.recorded_at, c.geom, c.prev_t, c.prev_geom, c.dist_m, c.kind as in_kind
    from private.classified_points(p_user, p_session, p_from - v_gap, p_to + v_gap) c
  ),
  kinds as (
    select *, lead(in_kind) over (order by recorded_at) as out_kind
    from seq
  ),
  shapes as (
    -- Walking segments, as [t0, t1] = [t_p, t_q].
    select extensions.st_makeline(prev_geom, geom) as g, prev_t as t0, recorded_at as t1, dist_m, true as is_segment
    from kinds
    where in_kind = 'walk' and recorded_at between p_from and p_to
    union all
    -- Points with no neighbor in reach: a disk around the point.
    select geom, recorded_at, recorded_at, 0, false
    from kinds
    where coalesce(in_kind, 'gap') = 'gap' and coalesce(out_kind, 'gap') = 'gap'
      and recorded_at between p_from and p_to
  ),
  fast as (
    -- The player's fast segments in every session that could overlap a
    -- candidate's buffer. A fast segment is at most max_gap_s long, so its
    -- start lies within max_gap_s before its end and is loaded too.
    select c.prev_t as t0, c.recorded_at as t1
    from private.classified_points(p_user, null, p_from - v_w - 2 * v_gap, p_to + v_w + v_gap) c
    where c.kind = 'fast'
  ),
  claimable as (
    select s.*
    from shapes s
    where (v_closed or s.t1 + v_w <= v_last)
      and not exists (
        select 1 from fast f
        where f.t0 <= s.t1 + v_w and f.t1 >= s.t0 - v_w)
  ),
  cells as (
    select c.cell, min(s.t1) as t
    from claimable s
    cross join lateral private.cells_near(extensions.st_transform(s.g, 3857), r.claim_radius_m + private.hero_bonus(p_user, 'strip_m')) as c (cell)
    group by c.cell
  ),
  inserted as (
    insert into public.claimed_cells (user_id, cell, first_claimed_at)
    select p_user, cell, t from cells
    on conflict (user_id, cell) do nothing
    returning cell, first_claimed_at
  ),
  segments as (
    -- Claimable walking segments that no earlier evaluation paid.
    select s.t0, s.t1, s.dist_m,
      private.tile_of(extensions.st_transform(extensions.st_lineinterpolatepoint(s.g, 0.5), 3857), r.cell_zoom) as mid
    from claimable s
    where s.is_segment
      and not exists (
        select 1 from public.walk_points x
        where x.user_id = p_user and x.session_id = p_session
          and x.paid_segment_start is not null
          and x.paid_segment_start < s.t1 and x.recorded_at > s.t0)
  ),
  marked as (
    update public.walk_points w
    set paid_segment_start = s.t0
    from segments s
    where w.user_id = p_user and w.session_id = p_session and w.recorded_at = s.t1
    returning 1
  ),
  usual as (
    -- On your own land: the cell under the middle was claimed well before the
    -- segment started, by an earlier walk or earlier in this one. A cell this
    -- statement inserts has first_claimed_at = cells.t.
    select s.mid, s.t1, s.dist_m
    from segments s
    left join public.claimed_cells cc on cc.user_id = p_user and cc.cell = s.mid
    left join cells nc on nc.cell = s.mid
    where coalesce(cc.first_claimed_at, nc.t) < s.t0 - v_own
      and s.dist_m > 0
  ),
  routes as (
    -- Route history: the tiles of each claimable shape's ends and middle, on
    -- the game day of its end. Same day rule as private.game_day, inlined.
    insert into public.route_tiles (user_id, tile, game_day)
    select distinct p_user, private.tile_of(extensions.st_transform(p.pt, 3857), dr.route_zoom),
      ((s.t1 at time zone v_tz) - v_reset)::date
    from claimable s
    cross join lateral (
      select (extensions.st_dumppoints(s.g)).geom as pt
      union all
      select extensions.st_lineinterpolatepoint(s.g, 0.5) where s.is_segment
    ) p
    on conflict do nothing
    returning 1
  ),
  hits as (
    -- Open offers a claimable shape passes within the collect radius of,
    -- while the offer is valid and after it was offered: the earliest pass.
    select o.id, min(s.t1) as t
    from public.detour_offers o
    join claimable s
      on extensions.st_dwithin(o.geom::extensions.geography, s.g::extensions.geography, dr.collect_radius_m)
    where o.user_id = p_user and o.collected_at is null
      and o.valid_until > p_from - v_gap
      and s.t1 >= greatest(o.valid_from, o.created_at) and s.t1 < o.valid_until
    group by o.id
  ),
  collected as (
    update public.detour_offers o
    set collected_at = h.t, collected_ref = p_ref
    from hits h
    where o.id = h.id and o.collected_at is null
    returning o.id, o.game_day, o.name, o.reward_kind, o.reward, o.xp, o.collected_at
  )
  select
    (select count(*) from inserted),
    (select coalesce(jsonb_agg(jsonb_build_object('cell', cell, 't', first_claimed_at)), '[]'::jsonb) from inserted),
    (select coalesce(jsonb_agg(jsonb_build_object('cell', mid, 't1', t1, 'm', dist_m)), '[]'::jsonb) from usual),
    (select count(*) from marked),
    (select count(*) from routes),
    (select jsonb_agg(jsonb_build_object('id', c.id, 'gameDay', c.game_day, 'name', c.name,
       'rewardKind', c.reward_kind, 'reward', c.reward, 'xp', c.xp, 'collectedAt', c.collected_at)
       order by c.collected_at, c.id) from collected c)
  into new_cells, v_new, v_usual, v_segments, v_routes, detours;

  if jsonb_array_length(v_new) > 0 or jsonb_array_length(v_usual) > 0 then
    reward := private.pay_walk(p_user, p_ref, v_new, v_usual);
  end if;

  -- Detour rewards, one ledger row per offer. The unique index on
  -- (user_id, ref) for reason detour makes a second payment fail loudly.
  for v_offer in
    select * from jsonb_to_recordset(coalesce(detours, '[]'::jsonb))
      as x (id bigint, "gameDay" date, "rewardKind" text, reward jsonb, xp numeric)
    order by id
  loop
    perform private.ensure_economy(p_user);
    perform private.credit(p_user, 'detour', v_offer.id::text,
      coalesce((v_offer.reward ->> 'gold')::numeric, 0), coalesce((v_offer.reward ->> 'wood')::numeric, 0),
      coalesce((v_offer.reward ->> 'stone')::numeric, 0), coalesce((v_offer.reward ->> 'crystal')::numeric, 0),
      coalesce((v_offer.reward ->> 'gems')::numeric, 0), v_offer.xp,
      jsonb_build_object('rewardKind', v_offer."rewardKind", 'gameDay', v_offer."gameDay", 'batch', p_ref));
  end loop;
end;
$$;

-- Wayfinder: walking pay measures km with the hero's own strip, so a wider strip pays per km walked, not per extra cell. As in 20261115160000_economy.sql, except where marked.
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
      u.pay_km * (v_walk -> (case u.kind when 'usual' then 'usualRoutes' else 'newGround' end) ->> 'goldPerKm')::numeric as gold,
      coalesce(v_walk -> (case u.kind when 'usual' then 'usualRoutes' else 'newGround' end)
        -> 'perKmByTerrain' -> u.terrain, '{}'::jsonb) as rates
    from usual_xp u
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', kind, 'day', day, 'area', area, 'pos', pos, 'known', terrain_known, 'terrain', terrain,
    'km', km, 'payKm', pay_km, 'xp', xp, 'gold', gold,
    'wood', case when terrain_known then pay_km * coalesce((rates ->> 'wood')::numeric, 0) else 0 end,
    'stone', case when terrain_known then pay_km * coalesce((rates ->> 'stone')::numeric, 0) else 0 end,
    'crystal', case when terrain_known then pay_km * coalesce((rates ->> 'crystal')::numeric, 0) else 0 end,
    'gems', case when terrain_known then pay_km * coalesce((rates ->> 'gems')::numeric, 0) else 0 end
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

-- Builder: buildings cost less wood and stone. As in 20261115170000_kingdom.sql, except where marked.
create or replace function private.build(p_user uuid, p_building text, p_level int, p_request_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_rules jsonb := private.economy_rules();
  v_def jsonb := v_rules -> 'buildings' -> p_building;
  v public.player_economy;
  v_prior jsonb;
  t record;
  v_current int;
  v_target int;
  v_lvl jsonb;
  v_cost jsonb;
  v_ruler int;
  v_need_ruler int;
  v_keep int;
  v_builds int;
  v_last_day date;
  v_missing jsonb;
  v_xp numeric;
  v_result jsonb;
begin
  if p_request_id is null then
    raise exception 'request id is required' using errcode = '22023';
  end if;
  if v_def is null or not p_building = any ((private.kingdom_settings()).plots) then
    raise exception 'unknown building %', p_building using errcode = '22023';
  end if;

  v := private.ensure_economy(p_user);
  select a.result into v_prior from public.kingdom_actions a where a.user_id = p_user and a.request_id = p_request_id;
  if found then
    return v_prior || jsonb_build_object('duplicate', true);
  end if;

  -- Pay missed Keep tax first, at the Keep level those days had.
  perform private.settle_keep_tax(p_user, p_at);
  select * into v from public.player_economy where user_id = p_user;

  v_current := private.building_level(p_user, p_building);
  v_target := v_current + 1;
  if p_level is not null and p_level <> v_target then
    return jsonb_build_object('ok', false,
      'reason', case when p_level <= v_current then 'already_built' else 'not_next_level' end,
      'building', p_building, 'level', v_current);
  end if;
  if v_target > (v_def ->> 'maxLevel')::int then
    return jsonb_build_object('ok', false, 'reason', 'max_level', 'building', p_building, 'level', v_current);
  end if;

  v_lvl := v_def -> 'levels' -> (v_target - 1);
  v_cost := private.hero_cost(p_user, v_lvl -> 'cost');
  v_ruler := private.ruler_level(v.ruler_xp);
  v_need_ruler := greatest((v_def ->> 'unlockRulerLevel')::int, (v_lvl ->> 'requiredRulerLevel')::int);
  if v_ruler < v_need_ruler then
    return jsonb_build_object('ok', false, 'reason', 'ruler_level', 'building', p_building, 'level', v_target,
      'required', v_need_ruler, 'current', v_ruler);
  end if;
  v_keep := private.keep_level(p_user);
  if v_lvl ->> 'requiredKeepLevel' is not null and v_keep < (v_lvl ->> 'requiredKeepLevel')::int then
    return jsonb_build_object('ok', false, 'reason', 'keep_level', 'building', p_building, 'level', v_target,
      'required', (v_lvl ->> 'requiredKeepLevel')::int, 'current', v_keep);
  end if;

  select * into t from private.kingdom_today(p_user, p_at);
  select count(*), max(a.game_day) into v_builds, v_last_day
  from public.kingdom_actions a
  where a.user_id = p_user and a.kind = 'build' and a.game_day >= t.today;
  if v_builds >= (v_rules -> 'construction' ->> 'buildsPerDay')::int then
    return jsonb_build_object('ok', false, 'reason', 'daily_limit', 'building', p_building, 'level', v_target,
      'nextBuildAt', private.game_day_start(v_last_day + 1, v.time_zone));
  end if;

  v_missing := private.missing(v, v_cost);
  if v_missing is not null then
    return jsonb_build_object('ok', false, 'reason', 'not_enough', 'building', p_building, 'level', v_target,
      'missing', v_missing);
  end if;

  v_xp := (v_lvl ->> 'constructionXp')::numeric;
  perform private.credit(p_user, 'build', p_request_id::text,
    -(v_cost ->> 'gold')::numeric, -(v_cost ->> 'wood')::numeric, -(v_cost ->> 'stone')::numeric,
    -(v_cost ->> 'crystal')::numeric, -(v_cost ->> 'gems')::numeric, v_xp,
    jsonb_build_object('building', p_building, 'level', v_target));

  insert into public.player_buildings as b (user_id, building, level, updated_at)
  values (p_user, p_building, v_target, p_at)
  on conflict (user_id, building) do update set level = excluded.level, updated_at = excluded.updated_at;

  v_result := jsonb_build_object('ok', true, 'duplicate', false, 'building', p_building, 'level', v_target,
    'cost', v_cost, 'xp', v_xp,
    'rulerLevel', private.ruler_level(v.ruler_xp + v_xp),
    'levelUp', private.ruler_level(v.ruler_xp + v_xp) > v_ruler);

  insert into public.kingdom_actions (user_id, request_id, kind, game_day, building, level, result, created_at)
  values (p_user, p_request_id, 'build', t.today, p_building, v_target, v_result, p_at);

  return v_result;
end;
$$;

-- Warlord: raids hit harder and lead the charge from further; Rider is in send_army. As in 20261204100000_army_reclaim.sql, except where marked.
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
    v_won := c.defeated_at is null and v_attack >= c.defense;
    v_share := case when v_won
      then least(s.win_loss_max, greatest(s.win_loss_min, s.win_loss_scale * (c.defense / greatest(v_attack, 1)) ^ 2))
      else s.defeat_loss end;
  else
    select array_agg(x) into v_left
    from unnest(m.cells) x
    where not exists (select 1 from public.claimed_cells cc where cc.user_id = m.user_id and cc.cell = x);
    v_required := coalesce(array_length(v_left, 1), 0) * rs.attack_per_cell;
    v_won := v_attack >= v_required;
    v_share := rs.loss_share;
  end if;

  select coalesce(jsonb_object_agg(u.key, case when u.key = any (s.never_lost) then 0
      else floor(u.value::int * v_share)::int end), '{}'::jsonb)
  into v_lost
  from jsonb_each_text(m.units) u;

  if m.kind = 'camp' then
    if v_won then
      v_loot := c.loot;
      perform private.credit(m.user_id, 'camp', m.id::text,
        (c.loot ->> 'gold')::numeric, (c.loot ->> 'wood')::numeric, (c.loot ->> 'stone')::numeric,
        (c.loot ->> 'crystal')::numeric, (c.loot ->> 'gems')::numeric, (c.loot ->> 'xp')::numeric,
        jsonb_build_object('camp', c.id, 'kind', c.kind));
      update public.mist_camps set defeated_at = m.arrive_at where id = c.id;
    end if;
    update public.marches
    set fought_at = m.arrive_at,
      result = jsonb_build_object('won', v_won, 'attack', v_attack, 'defense', c.defense, 'led', v_led,
        'lossShare', round(v_share, 4), 'lost', v_lost, 'loot', v_loot)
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

-- Rider: armies march faster. As in 20261204090000_mist_camps.sql, except where marked.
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
  v_week date;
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
  v_week := private.game_week(private.game_day(p_at, private.player_time_zone(p_user)));

  select * into c from public.mist_camps where id = p_camp and user_id = p_user and week = v_week;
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

-- Rider: armies march faster. As in 20261204100000_army_reclaim.sql, except where marked.
create or replace function private.send_reclaim(p_user uuid, p_lat float8, p_lng float8, p_units jsonb, p_request_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  s record;
  cs record;
  v_rules jsonb := private.economy_rules();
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
    v_attack := v_attack + u.n * (v_rules -> 'units' -> u.key ->> 'attack')::numeric;
    v_speed := least(coalesce(v_speed, (cs.unit_speed_kmh ->> u.key)::numeric), (cs.unit_speed_kmh ->> u.key)::numeric);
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

-- Rider: scouts walk faster. As in 20261204110000_watchtower_scouts.sql, except where marked.
create or replace function private.send_scout(p_user uuid, p_direction text, p_request_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  s record;
  v public.player_economy;
  v_prior public.scout_missions;
  v_cost jsonb;
  v_missing jsonb;
  v_range numeric;
  v_trip interval;
  v_m public.scout_missions;
begin
  if p_request_id is null then
    raise exception 'request id is required' using errcode = '22023';
  end if;
  if p_direction is null or not p_direction = any (array['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']) then
    raise exception 'unknown direction %', p_direction using errcode = '22023';
  end if;

  perform private.ensure_economy(p_user);
  select * into v_prior from public.scout_missions where user_id = p_user and request_id = p_request_id;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'mission', private.scout_json(v_prior));
  end if;
  perform private.settle_scouts(p_user, p_at);
  select * into s from private.scout_settings();

  if private.building_level(p_user, 'watchtower') < 1 then
    return jsonb_build_object('ok', false, 'reason', 'needs_watchtower');
  end if;
  if private.home_point(p_user) is null then
    return jsonb_build_object('ok', false, 'reason', 'no_home');
  end if;
  if (select count(*) from public.scout_missions m where m.user_id = p_user and m.returned_at is null) >= private.scouts_total(p_user) then
    return jsonb_build_object('ok', false, 'reason', 'no_scouts',
      'nextBackAt', (select min(m.return_at) from public.scout_missions m where m.user_id = p_user and m.returned_at is null));
  end if;

  perform private.settle_keep_tax(p_user, p_at);
  select * into v from public.player_economy where user_id = p_user;
  v_cost := jsonb_build_object('gold', s.cost_gold, 'wood', 0, 'stone', 0, 'crystal', 0, 'gems', 0);
  v_missing := private.missing(v, v_cost);
  if v_missing is not null then
    return jsonb_build_object('ok', false, 'reason', 'not_enough', 'missing', v_missing);
  end if;
  perform private.credit(p_user, 'scout', 'hire:' || p_request_id::text, -s.cost_gold, 0, 0, 0, 0, 0,
    jsonb_build_object('direction', p_direction));

  v_range := private.scout_range_m(p_user);
  v_trip := make_interval(secs => round(2 * v_range / (s.speed_kmh * (1 + private.hero_bonus(p_user, 'speed')) * 1000 / 3600.0))::float8);
  insert into public.scout_missions (user_id, request_id, direction, range_m, departed_at, return_at, cost)
  values (p_user, p_request_id, p_direction, v_range, p_at, p_at + v_trip, v_cost)
  returning * into v_m;

  return jsonb_build_object('ok', true, 'duplicate', false, 'mission', private.scout_json(v_m));
end;
$$;

-- Rider: the trip time the app shows. As in 20261204110000_watchtower_scouts.sql, except where marked.
create or replace function private.scouts_json(p_user uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with s as (
    select * from private.scout_settings()
  ),
  r as (
    select private.scout_range_m(p_user) as range_m
  )
  select jsonb_build_object(
    'total', private.scouts_total(p_user),
    'out', (select count(*) from public.scout_missions m where m.user_id = p_user and m.returned_at is null),
    'costGold', s.cost_gold,
    'rangeM', r.range_m,
    'tripMinutes', round(2 * r.range_m / (s.speed_kmh * (1 + private.hero_bonus(p_user, 'speed')) * 1000 / 60.0)),
    'missions', coalesce((select jsonb_agg(private.scout_json(m) order by m.return_at)
      from public.scout_missions m where m.user_id = p_user and m.returned_at is null), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(x.j order by x.t desc)
      from (select private.scout_json(m) as j, m.returned_at as t
            from public.scout_missions m where m.user_id = p_user and m.returned_at is not null
            order by m.returned_at desc limit 5) x), '[]'::jsonb))
  from s, r
$$;

-- Seer: scouts are never lost. As in 20261204110000_watchtower_scouts.sql, except where marked.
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
  v_week date;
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
      v_week := private.game_week(private.game_day(m.return_at, private.player_time_zone(p_user)));
      with found as (
        update public.mist_camps c
        set scouted_at = coalesce(c.scouted_at, m.return_at)
        where c.user_id = p_user and c.week = v_week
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

-- Seer: sight into the Mist; Warlord and Rider: the rules the app previews a march with. As in 20261204110000_watchtower_scouts.sql, except where marked.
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
    select private.game_week(private.game_day(p_at, private.player_time_zone(p_user))) as week
  ),
  sight as (
    select case when t.level > 0
      then coalesce((private.economy_rules() -> 'buildings' -> 'watchtower' -> 'levels' -> (t.level - 1) -> 'effects' ->> 'mistSightM')::numeric, 0)
      else 0 end + private.hero_bonus(p_user, 'sight_m') as m
    from (select private.building_level(p_user, 'watchtower') as level) t
  )
  select jsonb_build_object(
    'camps', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', c.id, 'tier', c.tier, 'kind', c.kind, 'name', c.name, 'spotKind', c.spot_kind,
          'spotSubtype', c.spot_subtype,
          'lat', extensions.st_y(c.geom), 'lng', extensions.st_x(c.geom),
          'distanceM', c.distance_m, 'defense', c.defense, 'loot', c.loot,
          'defeated', c.defeated_at is not null,
          'scouted', c.scouted_at is not null,
          'targeted', exists (select 1 from public.marches m where m.camp_id = c.id and m.returned_at is null))
        order by c.tier)
      from public.mist_camps c, w, sight
      where c.user_id = p_user and c.week = w.week
        and (c.tier = 1 or c.scouted_at is not null or c.defeated_at is not null or c.distance_m <= sight.m
          or exists (select 1 from public.marches m where m.camp_id = c.id))), '[]'::jsonb),
    'march', (select private.march_json(m) from public.marches m where m.user_id = p_user
              order by m.departed_at desc, m.id desc limit 1),
    'away', coalesce((select m.units from public.marches m where m.user_id = p_user and m.returned_at is null), '{}'::jsonb),
    'rules', jsonb_build_object(
      'unitSpeedKmh', s.unit_speed_kmh, 'winLossScale', s.win_loss_scale, 'winLossMin', s.win_loss_min,
      'winLossMax', s.win_loss_max, 'defeatLoss', s.defeat_loss, 'neverLost', to_jsonb(s.never_lost),
      'leadRadiusM', greatest(s.lead_radius_m, private.hero_bonus(p_user, 'lead_radius_m')), 'leadBonus', s.lead_bonus,
      'attackBonus', private.hero_bonus(p_user, 'attack'), 'speedBonus', private.hero_bonus(p_user, 'speed'),
      'reclaimRadiusM', rs.radius_m, 'reclaimAttackPerCell', rs.attack_per_cell, 'reclaimLoss', rs.loss_share))
  from s, rs
$$;

-- The economy as the app shows it, now with the Ruler. As in *_mist_surge.sql otherwise.
create or replace function private.economy_json(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'resources', jsonb_build_object(
      'gold', floor(e.gold), 'wood', floor(e.wood), 'stone', floor(e.stone),
      'crystal', floor(e.crystal), 'gems', floor(e.gems)),
    'tradeTickets', floor(e.trade_tickets),
    'rulerXp', floor(e.ruler_xp),
    'rulerLevel', private.ruler_level(e.ruler_xp),
    'timeZone', e.time_zone,
    'gameDay', private.game_day(p_at, e.time_zone),
    'keepTaxPaidThrough', e.keep_tax_paid_through,
    'today', jsonb_build_object(
      'usualKm', coalesce(d.usual_km, 0),
      'usualPaidKm', coalesce(d.usual_paid_km, 0),
      'usualCapKm', (private.economy_rules() -> 'walking' -> 'usualRoutes' ->> 'dailyCapKm')::numeric,
      'usualXp', coalesce(d.usual_xp, 0),
      'newGroundKm', coalesce(d.new_ground_km, 0),
      'newGroundXp', coalesce(d.new_ground_xp, 0)),
    'pendingTerrainKm', (select coalesce(sum(km), 0) from public.terrain_pending tp where tp.user_id = p_user),
    'ruler', private.ruler_json(p_user, p_at))
  from public.player_economy e
  left join public.economy_days d on d.user_id = e.user_id and d.game_day = private.game_day(p_at, e.time_zone)
  where e.user_id = p_user
$$;

-- ---------------------------------------------------------------------------
-- API
-- ---------------------------------------------------------------------------

-- Picks the caller's hero and names their Ruler. Errors: 42501 when not
-- signed in, 22023 for an unknown hero.
create function public.set_ruler(p_hero text, p_name text)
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
  return private.set_ruler(v_user, p_hero, p_name, now());
end;
$$;

comment on function public.set_ruler(text, text) is
  'Picks the caller''s hero (once a season after the first pick) and names their Ruler.';

-- The caller's Ruler, or null before they pick a hero. Errors: 42501 when not signed in.
create function public.get_ruler()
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
  return private.ruler_json(v_user, now());
end;
$$;

-- Function privileges.
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.set_ruler(text, text) from public, anon;
revoke all on function public.get_ruler() from public, anon;
grant execute on function public.set_ruler(text, text) to authenticated;
grant execute on function public.get_ruler() to authenticated;
