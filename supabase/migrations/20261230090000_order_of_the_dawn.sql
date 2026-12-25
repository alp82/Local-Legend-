-- The Dawn Gate is now called the Order of the Dawn, and the old Order of the Dawn, with its
-- beacons, is gone (docs/kingdom.md).
--
-- The Angels' building keeps its id, dawnGate: apps from before this know orderOfTheDawn as the
-- beacon building. Its new name comes with the economy rules (20261230090001_economy_rules.sql).
--
-- 1. Players who had built the old Order get back everything they paid for it, over the
--    Treasury's caps if need be. They keep the XP.
-- 2. The old Order can't be built any more.
-- 3. Beacons no longer protect land in a surge; Wards still do.
-- 4. The beacons and their functions go.

-- Every migration sets a lock timeout for the session (docs/deploy.md).
set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- 1. The refund
-- ---------------------------------------------------------------------------

-- What each level cost is in the ledger, as it was paid (the Builder pays less).
with paid as (
  select l.user_id, -sum(l.gold) as gold, -sum(l.wood) as wood, -sum(l.stone) as stone,
    -sum(l.crystal) as crystal, -sum(l.gems) as gems
  from public.economy_ledger l
  where l.reason = 'build' and l.details ->> 'building' = 'orderOfTheDawn'
  group by l.user_id
),
back as (
  update public.player_economy e
  set gold = e.gold + p.gold, wood = e.wood + p.wood, stone = e.stone + p.stone,
    crystal = e.crystal + p.crystal, gems = e.gems + p.gems, updated_at = now()
  from paid p
  where e.user_id = p.user_id
  returning p.*
)
insert into public.economy_ledger (user_id, reason, ref, gold, wood, stone, crystal, gems, xp, details)
select b.user_id, 'build', 'refund:orderOfTheDawn', b.gold, b.wood, b.stone, b.crystal, b.gems, 0,
  '{"refund": "orderOfTheDawn"}'::jsonb
from back b;

delete from public.player_buildings where building = 'orderOfTheDawn';

-- ---------------------------------------------------------------------------
-- 2. The buildings there are
-- ---------------------------------------------------------------------------

-- As in 20261212090000_all_buildings.sql, without the old Order of the Dawn.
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
               'stable', 'mageGuild', 'tradingPost', 'cartographersGuild', 'dawnGate', 'grailWonder'],
         array['pikeman', 'archer', 'knight', 'battlemage', 'angel'],
         1000
$$;

-- ---------------------------------------------------------------------------
-- 3. The surge and the powers, without beacons
-- ---------------------------------------------------------------------------

-- As in 20261213090000_building_powers.sql, except only Wards protect land.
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
  -- Wards in force when the surge is due, in EPSG:3857.
  zones as (
    select extensions.st_x(z.g) as zx, extensions.st_y(z.g) as zy, z.r * cosh(extensions.st_y(z.g) / 6378137.0) as zr
    from (
      select extensions.st_transform(w.geom, 3857) as g, w.radius_m as r
      from public.spell_casts w
      where w.user_id = p_user and w.spell = 'ward' and w.cast_at <= p_due_at and w.until >= p_due_at
    ) z
  ),
  cells as (
    select c.cell, c.first_claimed_at,
      -k.h + ((c.cell / k.n) + 0.5) * k.cs as cx,
      k.h - ((c.cell % k.n) + 0.5) * k.cs as cy,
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
         -- Inside a Ward.
         when exists (select 1 from zones z where (c.cx - z.zx) ^ 2 + (c.cy - z.zy) ^ 2 <= z.zr ^ 2) then 'protected'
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

-- As in 20261213090000_building_powers.sql, without beacons.
create or replace function private.powers_json(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with e as (
    select * from public.player_economy where user_id = p_user
  ),
  d as (
    select x.today, private.game_week(x.today) as week
    from e, lateral (select private.game_day(p_at, e.time_zone) as today) x
  ),
  bought as (
    select coalesce(sum(t.crystal_bought), 0) as crystal, coalesce(sum(t.gems_bought), 0) as gems
    from public.trades t, d where t.user_id = p_user and t.week = d.week
  ),
  casts as (
    select
      bool_or(c.spell = 'lure' and c.game_day = d.today) as lure_today,
      bool_or(c.spell = 'farSight' and c.game_day = d.today) as far_sight_today,
      bool_or(c.spell = 'rally' and c.used_at is null) as rally_ready
    from public.spell_casts c, d where c.user_id = p_user
  )
  select jsonb_build_object(
    'tradeTickets', floor(e.trade_tickets),
    'tradingPostLevel', private.building_level(p_user, 'tradingPost'),
    'crystalBoughtThisWeek', bought.crystal,
    'gemsBoughtThisWeek', bought.gems,
    'mageGuildLevel', private.building_level(p_user, 'mageGuild'),
    'lureCastToday', coalesce(casts.lure_today, false),
    'farSightCastToday', coalesce(casts.far_sight_today, false),
    'rallyReady', coalesce(casts.rally_ready, false),
    'tomorrowOffers', case when casts.far_sight_today then private.detour_offers_json(p_user, d.today + 1) end,
    -- Beacons are gone, but apps from before that read these three.
    'beaconSlots', 0,
    'beaconRadiusM', 0,
    'beacons', '[]'::jsonb,
    'wards', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'lat', extensions.st_y(c.geom), 'lng', extensions.st_x(c.geom),
        'radiusM', c.radius_m, 'until', c.until) order by c.id)
      from public.spell_casts c where c.user_id = p_user and c.spell = 'ward' and c.until > p_at), '[]'::jsonb),
    'scries', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'lat', extensions.st_y(c.geom), 'lng', extensions.st_x(c.geom),
        'radiusM', c.radius_m, 'until', c.until) order by c.id)
      from public.spell_casts c where c.user_id = p_user and c.spell = 'scry' and c.until > p_at), '[]'::jsonb))
  from e, d, bought, casts
$$;

comment on function public.get_powers() is
  'The caller''s trade tickets and limits, spells cast, Wards and Scry patches.';

-- ---------------------------------------------------------------------------
-- 4. Beacons go
-- ---------------------------------------------------------------------------

drop function public.place_beacon(float8, float8, uuid);
drop function public.remove_beacon(bigint);
drop function private.place_beacon(uuid, float8, float8, uuid, timestamptz);
drop function private.beacon_reach(uuid);
-- Only beacons asked where the player had walked.
drop function private.visited_near(uuid, extensions.geometry, float8, date, date);
drop table public.player_beacons;

revoke all on all functions in schema private from public, anon, authenticated;
