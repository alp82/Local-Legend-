-- Weekend bosses (docs/bosses.md).
--
-- Every Saturday and Sunday one of four bosses stands at up to three places around each player:
-- one within a walk of the castle, so everyone has one, and the others at the busiest landmarks
-- within a few kilometers. The boss is the same for everybody and changes every weekend. Within
-- fight_radius_m of one of its places the player can fight it, once a weekend, win or lose. A won
-- fight pays gold and XP and a piece of the boss's artifact, a small lasting bonus; three pieces
-- merge into the great artifact, a much stronger one.
--
--   1. claim_boss_areas (service role) leases the map areas around the castle that never loaded,
--      nearest first. The sites Edge Function fetches and ingests them as usual.
--   2. get_bosses (the player) picks the weekend's places once their areas are there, keeps them,
--      and returns the weekend, the places, the player's Attack against the boss and the artifacts.
--   3. fight_boss (the player) decides the fight from the five strikes the player made and pays it
--      once. merge_artifact (the player) merges three pieces.
--
-- Artifacts reach the rest of the game through private.hero_bonus, like the heroes' gifts.

set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

create function private.boss_settings(
  -- The bosses, in the order the weekends bring them: the unit it's weak to, and its artifact.
  out bosses jsonb,
  -- The Saturday the first of them came.
  out first_weekend date,
  -- A boss's health at Keep level 1 and its growth per Keep level, and at least this share of the
  -- player's own Attack when the week's boss is made (before the bonus of heroes and artifacts),
  -- so an army never grows past the bosses. The share of it a player's very first boss has, and
  -- what each win against the same boss adds (win_max times at most).
  out health numeric, out keep_growth numeric, out army_share numeric, out first_share numeric, out win_growth numeric, out win_max int,
  -- The Ruler's own Attack: base, and more per Ruler level. Units the boss is weak to hit harder.
  out ruler_base numeric, out ruler_per_level numeric, out weak_bonus numeric,
  -- A fight is this many strikes, each a share of the player's Attack times how well it landed.
  out strikes int, out grades jsonb,
  -- How close the player has to be, in meters, and how much of the phone's own error is forgiven.
  out fight_radius_m float8, out accuracy_m float8,
  -- The near place: between these distances of the castle, or up to near_last_m when nothing's there.
  out near_min_m float8, out near_max_m float8, out near_last_m float8,
  -- The other places: landmarks within far_radius_m, this far apart; spots in all with the near one.
  out far_radius_m float8, out spacing_m float8, out spots int,
  -- Places rotate: one that had a boss in the last repeat_weeks weekends counts this much.
  out repeat_weeks int, out repeat_share numeric,
  -- A castle moved farther than this gets new places, unless the weekend's fight is over.
  out moved_m float8,
  -- Map areas leased per call, at most.
  out max_areas int,
  -- Pieces that merge, and how often one artifact can be made greater.
  out merge_pieces int, out max_stars int,
  -- What a fight pays at Keep level 1: gold, wood and stone grow per Keep level, the rest stays.
  out won jsonb, out lost jsonb, out reward_growth numeric
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select
    '[{"id": "brute",  "weakTo": "pikeman",    "artifact": "rhinoHorn"},
      {"id": "goblin", "weakTo": "archer",     "artifact": "goblinKeys"},
      {"id": "shaman", "weakTo": "knight",     "artifact": "stormAmulet"},
      {"id": "elder",  "weakTo": "battlemage", "artifact": "stoneCrown"}]'::jsonb,
    date '2026-12-26',
    90, 1.35, 0.85, 0.7, 0.1, 3,
    40, 10, 0.5,
    5, '{"miss": 0.5, "good": 1, "perfect": 1.5}'::jsonb,
    100.0::float8, 50.0::float8,
    400.0::float8, 1500.0::float8, 2500.0::float8,
    5000.0::float8, 1200.0::float8, 3,
    3, 0.25,
    1000.0::float8,
    6,
    3, 3,
    '{"gold": 600, "wood": 8, "stone": 8, "crystal": 3, "gems": 2, "xp": 150}'::jsonb,
    '{"gold": 150, "wood": 0, "stone": 0, "crystal": 0, "gems": 0, "xp": 40}'::jsonb,
    1.2
$$;

comment on function private.boss_settings() is 'Weekend bosses: every number, in one place (docs/bosses.md).';

-- What an artifact adds: bonus is the key private.hero_bonus asks for, each a loose piece's share,
-- great the merged artifact's share at one, two and three stars.
create function private.artifact_settings()
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $$
  select '{
    "rhinoHorn":   {"bonus": "attack",  "each": 0.03, "great": [0.20, 0.28, 0.35]},
    "goblinKeys":  {"bonus": "tax",     "each": 0.05, "great": [0.25, 0.35, 0.45]},
    "stormAmulet": {"bonus": "speed",   "each": 0.05, "great": [0.30, 0.45, 0.60]},
    "stoneCrown":  {"bonus": "defense", "each": 0.03, "great": [0.20, 0.28, 0.35]}
  }'::jsonb
$$;

comment on function private.artifact_settings() is 'Artifacts: what a piece and the great artifact add (docs/bosses.md).';

-- How popular a place is on its own. Its block of the map counts for as much as all of them together.
create function private.boss_place_weight(p_subtype text)
returns numeric
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case p_subtype
    when 'attraction' then 3 when 'castle' then 3 when 'museum' then 2 when 'viewpoint' then 2
    when 'monument' then 2 when 'ruins' then 2 when 'historic' then 2 when 'park' then 1.5
    when 'artwork' then 1 else 0 end::numeric
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.boss_weekends (
  user_id uuid not null references auth.users (id) on delete cascade,
  weekend date not null,
  boss text not null,
  health int not null check (health > 0),
  center extensions.geometry(point, 4326) null,
  far_picked boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, weekend)
);

comment on table public.boss_weekends is
  'A player''s boss each weekend (its Saturday), made the first time the app asks in the week before: its health, set then, and the point its places were picked around.';

create table public.boss_spots (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  weekend date not null,
  slot int not null check (slot between 1 and 5),
  kind text not null,
  name text null,
  geom extensions.geometry(point, 4326) not null,
  distance_m int not null,
  unique (user_id, weekend, slot),
  foreign key (user_id, weekend) references public.boss_weekends (user_id, weekend) on delete cascade
);

comment on table public.boss_spots is
  'Where a weekend''s boss stands for a player. Slot 1 is the place near the castle; the others are landmarks farther out. kind: a site''s subtype, a detour spot''s kind, or land for a street of the player''s own.';

create table public.boss_fights (
  user_id uuid not null references auth.users (id) on delete cascade,
  weekend date not null,
  request_id uuid not null,
  boss text not null,
  won boolean not null,
  result jsonb not null,
  fought_at timestamptz not null default now(),
  primary key (user_id, weekend)
);

comment on table public.boss_fights is 'One fight a player a weekend, and what came of it.';

create table public.player_artifacts (
  user_id uuid not null references auth.users (id) on delete cascade,
  artifact text not null,
  pieces int not null default 0 check (pieces >= 0),
  stars int not null default 0 check (stars >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, artifact)
);

comment on table public.player_artifacts is
  'Loose pieces of each artifact, and how many times three of them were merged into the great one (its stars).';

revoke all on table public.boss_weekends, public.boss_spots, public.boss_fights, public.player_artifacts from anon, authenticated;
alter table public.boss_weekends enable row level security;
alter table public.boss_spots enable row level security;
alter table public.boss_fights enable row level security;
alter table public.player_artifacts enable row level security;
-- No policies: players read and change these only through the functions below.

alter table public.economy_ledger drop constraint economy_ledger_reason_check;
alter table public.economy_ledger add constraint economy_ledger_reason_check
  check (reason in ('start', 'keep_tax', 'walk', 'terrain', 'build', 'recruit', 'detour', 'surge', 'camp', 'scout',
                    'mine', 'mine_output', 'goal', 'tickets', 'trade', 'spell', 'deed', 'upgrade', 'boss'));
create unique index economy_ledger_boss_once on public.economy_ledger (user_id, ref) where reason = 'boss';

alter table public.analytics_events drop constraint analytics_events_event_check;
alter table public.analytics_events add constraint analytics_events_event_check check (event in (
  'app_open', 'walk_batch', 'detour_offered', 'detour_collected', 'building_built', 'units_recruited', 'units_upgraded',
  'surge_result', 'boss_fought'));

-- ---------------------------------------------------------------------------
-- Artifacts
-- ---------------------------------------------------------------------------

-- What one artifact adds with these pieces and stars. Loose pieces count up to the number that
-- merges, so keeping them never beats merging.
create function private.artifact_share(p_artifact text, p_pieces int, p_stars int)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select coalesce((x.a ->> 'each')::numeric * least(p_pieces, s.merge_pieces), 0)
    + case when p_stars > 0 then (x.a -> 'great' ->> (least(p_stars, s.max_stars) - 1))::numeric else 0 end
  from (select private.artifact_settings() -> p_artifact as a) x, private.boss_settings() s
$$;

create function private.artifact_bonus(p_user uuid, p_key text)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(private.artifact_share(pa.artifact, pa.pieces, pa.stars)), 0)
  from public.player_artifacts pa
  where pa.user_id = p_user and private.artifact_settings() -> pa.artifact ->> 'bonus' = p_key
$$;

comment on function private.artifact_bonus(uuid, text) is 'What the player''s artifacts add to one of private.hero_bonus''s keys.';

-- As in 20261213090000_building_powers.sql, and now the artifacts too.
create or replace function private.hero_bonus(p_user uuid, p_key text)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce((private.hero_settings() -> private.hero(p_user) ->> p_key)::numeric, 0)
    + case when p_key = 'strip_m' then private.cartographer_strip_m(p_user) else 0 end
    + case when p_key in ('attack', 'defense', 'tax', 'speed') then private.artifact_bonus(p_user, p_key) else 0 end
$$;

create function private.artifacts_json(p_user uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_agg(jsonb_build_object(
      'id', t.b ->> 'artifact', 'boss', t.b ->> 'id',
      'pieces', coalesce(pa.pieces, 0), 'stars', coalesce(pa.stars, 0),
      'share', private.artifact_share(t.b ->> 'artifact', coalesce(pa.pieces, 0), coalesce(pa.stars, 0)),
      'each', (x.a ->> 'each')::numeric, 'great', x.a -> 'great')
    order by t.n)
  from private.boss_settings() s
    cross join lateral jsonb_array_elements(s.bosses) with ordinality as t (b, n)
    cross join lateral (select private.artifact_settings() -> (t.b ->> 'artifact') as a) x
    left join public.player_artifacts pa on pa.user_id = p_user and pa.artifact = t.b ->> 'artifact'
$$;

-- ---------------------------------------------------------------------------
-- Which boss, and when
-- ---------------------------------------------------------------------------

-- The Saturday of the weekend a game day is in or before.
create function private.boss_weekend_of(p_day date)
returns date
language sql
immutable
parallel safe
set search_path = ''
as $$
  select p_day + (6 - extract(isodow from p_day)::int)
$$;

create function private.boss_of(p_weekend date)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select s.bosses -> ((((p_weekend - s.first_weekend) / 7) % n.n + n.n) % n.n)
  from private.boss_settings() s cross join lateral (select jsonb_array_length(s.bosses) as n) n
$$;

-- The player's Attack against a boss before the bonus of their hero and artifacts: the Ruler's own,
-- and every unit at home, half again for the one the boss is weak to (null for none). No unit is
-- ever lost to a boss.
create function private.boss_power(p_user uuid, p_weak_to text)
returns numeric
language sql
stable
set search_path = ''
as $$
  select s.ruler_base + s.ruler_per_level * coalesce((
      select private.ruler_level(e.ruler_xp) from public.player_economy e where e.user_id = p_user), 1)
    + coalesce((
      select sum(g.count * (t.t ->> 'attack')::numeric
        * case when regexp_replace(g.unit, '-2$', '') = p_weak_to then 1 + s.weak_bonus else 1 end)
      from public.player_garrison g cross join lateral (select private.troop(g.unit) as t) t
      where g.user_id = p_user and t.t is not null), 0)
  from private.boss_settings() s
$$;

create function private.boss_attack(p_user uuid, p_boss jsonb)
returns int
language sql
stable
set search_path = ''
as $$
  select round(private.boss_power(p_user, p_boss ->> 'weakTo') * (1 + private.hero_bonus(p_user, 'attack')))::int
$$;

-- A boss's health for a player now: it grows with the Keep, with the army they have as the week's
-- boss is made, and each time they've beaten it. What they recruit after that, the unit it's weak
-- to, their hero and their artifacts are their edge.
create function private.boss_health(p_user uuid, p_boss text)
returns int
language sql
stable
set search_path = ''
as $$
  select round(greatest(
      s.health * s.keep_growth ^ (greatest(private.keep_level(p_user), 1) - 1),
      s.army_share * private.boss_power(p_user, null))
    * case when w.beaten = 0 then s.first_share else 1 + s.win_growth * least(w.same, s.win_max) end)::int
  from private.boss_settings() s,
    (select count(*) as beaten, count(*) filter (where f.boss = p_boss) as same
     from public.boss_fights f where f.user_id = p_user and f.won) w
$$;

-- A reward at the player's Keep level: gold in tens, wood and stone whole.
create function private.boss_reward(p_user uuid, p_base jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select p_base || jsonb_build_object(
    'gold', round((p_base ->> 'gold')::numeric * g.g / 10) * 10,
    'wood', round((p_base ->> 'wood')::numeric * g.g),
    'stone', round((p_base ->> 'stone')::numeric * g.g))
  from (select s.reward_growth ^ (greatest(private.keep_level(p_user), 1) - 1) as g from private.boss_settings() s) g
$$;

-- ---------------------------------------------------------------------------
-- Where
-- ---------------------------------------------------------------------------

-- The map areas (zoom 14 tiles, as in site_rules) within p_radius_m of a point, with each one's
-- distance from it. As private.first_mine_areas, for any distance.
create function private.areas_within(p_at extensions.geometry, p_radius_m float8)
returns table (area bigint, d float8)
language sql
stable
set search_path = ''
as $$
  with k as (
    select m.g, p_radius_m * private.mercator_scale(extensions.st_y(m.g)) as rr,
      2 * 20037508.342789244 / (2 ^ s.area_zoom) as ts, (2 ^ s.area_zoom)::bigint as n, s.area_zoom as z
    from private.site_rules() s, lateral (select extensions.st_transform(p_at, 3857) as g) m
  )
  select t.a, extensions.st_distance(private.tile_envelope(t.a, k.z), k.g)
  from k,
    generate_series(
      greatest(floor((extensions.st_x(k.g) - k.rr + 20037508.342789244) / k.ts), 0)::bigint,
      least(floor((extensions.st_x(k.g) + k.rr + 20037508.342789244) / k.ts), k.n - 1)::bigint) as tx(x),
    generate_series(
      greatest(floor((20037508.342789244 - extensions.st_y(k.g) - k.rr) / k.ts), 0)::bigint,
      least(floor((20037508.342789244 - extensions.st_y(k.g) + k.rr) / k.ts), k.n - 1)::bigint) as ty(y),
    lateral (select tx.x * k.n + ty.y as a) t
  where extensions.st_dwithin(private.tile_envelope(t.a, k.z), k.g, k.rr)
$$;

-- Whether every area within p_radius_m has loaded. One whose fetch failed doesn't hold a pick up.
create function private.areas_ready(p_at extensions.geometry, p_radius_m float8)
returns boolean
language sql
stable
set search_path = ''
as $$
  select not exists (
    select 1 from private.areas_within(p_at, p_radius_m) w
    left join public.site_areas sa on sa.area = w.area
    where sa.fetched_at is null and sa.failed_at is null)
$$;

-- The landmarks a boss can stand at within a distance, best first. The map is cut into blocks
-- (zoom 16 tiles, about 400 m wide in Montreal); a block counts for everything worth seeing in it,
-- so the places people go to come out on top, and its best named place stands for it. The order
-- also turns with the weekend, the same way for everyone, so neighbors get the same places; a place
-- the player had lately comes late.
create function private.boss_landmarks(p_user uuid, p_weekend date, p_at extensions.geometry, p_min_m float8, p_max_m float8)
returns table (kind text, name text, geom extensions.geometry, distance_m float8, score numeric)
language sql
stable
set search_path = ''
as $$
  with k as (
    select s.repeat_weeks, s.repeat_share, m.c, private.mercator_scale(extensions.st_y(m.c)) as k
    from private.boss_settings() s, lateral (select extensions.st_transform(p_at, 3857) as c) m
  ),
  worth as (
    select si.id, si.subtype, si.name, si.geom, private.boss_place_weight(si.subtype) as w,
      private.tile_of(extensions.st_transform(si.geom, 3857), 16) as block
    from k, public.sites si
    where si.kind = 'place' and private.boss_place_weight(si.subtype) > 0
      and si.geom operator(extensions.&&) extensions.st_transform(extensions.st_expand(k.c, p_max_m * k.k), 4326)
  ),
  blocks as (
    select w.block, least(sum(w.w), 12) as crowd from worth w group by w.block
  ),
  near as (
    select w.*, extensions.st_distance(extensions.st_transform(w.geom, 3857), k.c) / k.k as m
    from worth w cross join k
    where w.name is not null
  ),
  best as (
    select distinct on (n.block) n.*, b.crowd
    from near n join blocks b on b.block = n.block
    where n.m between p_min_m and p_max_m
    order by n.block, n.w desc, n.id
  )
  select b.subtype, b.name, b.geom, b.m, x.score
  from best b cross join k
    cross join lateral (
      select b.crowd * (0.5 + private.unit_hash('boss' || p_weekend::text || b.block::text))::numeric
        * case when exists (
            select 1 from public.boss_spots o
            where o.user_id = p_user and o.weekend < p_weekend and o.weekend >= p_weekend - 7 * k.repeat_weeks
              and private.tile_of(extensions.st_transform(o.geom, 3857), 16) = b.block)
          then k.repeat_share else 1 end as score) x
  order by x.score desc, b.id
$$;

-- Gives the weekend its place near the castle: a landmark in reach, else a park or a square, else
-- a path or a street, else a street of the player's own, so that nobody has to live in a city.
-- Nothing while the map around the castle is still loading.
create function private.pick_near_boss(p_user uuid, p_weekend date, p_at extensions.geometry)
returns void
language plpgsql
set search_path = ''
as $$
declare
  s record;
  v_c extensions.geometry := extensions.st_transform(p_at, 3857);
  v_k float8 := private.mercator_scale(extensions.st_y(extensions.st_transform(p_at, 3857)));
  v record;
begin
  select * into s from private.boss_settings();
  if not private.areas_ready(p_at, s.near_max_m) then
    return;
  end if;

  select l.kind, l.name, l.geom, l.distance_m into v
  from private.boss_landmarks(p_user, p_weekend, p_at, s.near_min_m, s.near_max_m) l limit 1;
  if not found then
    select sp.kind, sp.name, sp.geom, d.m as distance_m into v
    from public.detour_spots sp
    cross join lateral (select extensions.st_distance(extensions.st_transform(sp.geom, 3857), v_c) / v_k as m) d
    where sp.geom operator(extensions.&&) extensions.st_transform(extensions.st_expand(v_c, s.near_last_m * v_k), 4326)
      and d.m between s.near_min_m and s.near_last_m
    order by d.m > s.near_max_m, array_position(array['park', 'square', 'place', 'path', 'street'], sp.kind) nulls last,
      sp.name is null, private.unit_hash('boss' || p_user::text || p_weekend::text || sp.id::text), sp.id
    limit 1;
  end if;
  if not found then
    select l.kind, l.name, l.geom, l.distance_m into v
    from private.boss_landmarks(p_user, p_weekend, p_at, s.near_min_m, s.near_last_m) l limit 1;
  end if;
  if not found then
    select 'land'::text as kind, null::text as name, extensions.st_transform(x.g, 4326) as geom, x.m as distance_m into v
    from (
      select cc.cell, e.g, extensions.st_distance(e.g, v_c) / v_k as m
      from public.claimed_cells cc
      cross join lateral (select extensions.st_centroid(private.cell_envelope(cc.cell)) as g) e
      where cc.user_id = p_user
    ) x
    where x.m <= s.near_max_m
    order by x.m < s.near_min_m, private.unit_hash('boss' || p_weekend::text || x.cell::text), x.cell
    limit 1;
  end if;
  if found then
    insert into public.boss_spots (user_id, weekend, slot, kind, name, geom, distance_m)
    values (p_user, p_weekend, 1, v.kind, v.name, v.geom, round(v.distance_m))
    on conflict do nothing;
  end if;
end;
$$;

-- Fills the weekend's other places with the best landmarks farther out, apart from each other.
create function private.pick_far_bosses(p_user uuid, p_weekend date, p_at extensions.geometry)
returns void
language plpgsql
set search_path = ''
as $$
declare
  s record;
  v record;
  v_slot int := 1;
begin
  select * into s from private.boss_settings();
  if not private.areas_ready(p_at, s.far_radius_m) then
    return;
  end if;
  for v in select * from private.boss_landmarks(p_user, p_weekend, p_at, s.near_min_m, s.far_radius_m) loop
    exit when v_slot >= s.spots;
    continue when exists (
      select 1 from public.boss_spots o
      where o.user_id = p_user and o.weekend = p_weekend
        and extensions.st_dwithin(o.geom::extensions.geography, v.geom::extensions.geography, s.spacing_m));
    v_slot := v_slot + 1;
    insert into public.boss_spots (user_id, weekend, slot, kind, name, geom, distance_m)
    values (p_user, p_weekend, v_slot, v.kind, v.name, v.geom, round(v.distance_m))
    on conflict do nothing;
  end loop;
  update public.boss_weekends w set far_picked = true where w.user_id = p_user and w.weekend = p_weekend;
end;
$$;

-- The player's weekend, made the first time it's asked for, with the places it can have by now. A
-- player without a castle gets them around p_place (where they are, or the place they picked to start).
create function private.boss_weekend(p_user uuid, p_at timestamptz, p_place extensions.geometry default null)
returns public.boss_weekends
language plpgsql
set search_path = ''
as $$
declare
  s record;
  v public.boss_weekends;
  v_weekend date := private.boss_weekend_of(private.game_day(p_at, private.player_time_zone(p_user)));
  v_center extensions.geometry;
begin
  select * into s from private.boss_settings();
  -- One pick at a time: the map and the Ruler screen can ask together.
  perform pg_advisory_xact_lock(hashtextextended('boss:' || p_user::text, 0));
  v_center := coalesce(extensions.st_transform(private.home_point(p_user), 4326), p_place);

  select * into v from public.boss_weekends w where w.user_id = p_user and w.weekend = v_weekend;
  if not found then
    insert into public.boss_weekends (user_id, weekend, boss, health, center)
    values (p_user, v_weekend, private.boss_of(v_weekend) ->> 'id',
      private.boss_health(p_user, private.boss_of(v_weekend) ->> 'id'), v_center)
    returning * into v;
  elsif v_center is not null
    and (v.center is null or not extensions.st_dwithin(v.center::extensions.geography, v_center::extensions.geography, s.moved_m))
    and not exists (select 1 from public.boss_fights f where f.user_id = p_user and f.weekend = v_weekend) then
    delete from public.boss_spots b where b.user_id = p_user and b.weekend = v_weekend;
    update public.boss_weekends w set center = v_center, far_picked = false
    where w.user_id = p_user and w.weekend = v_weekend
    returning * into v;
  end if;

  if v.center is not null then
    if not exists (select 1 from public.boss_spots b where b.user_id = p_user and b.weekend = v_weekend and b.slot = 1) then
      perform private.pick_near_boss(p_user, v_weekend, v.center);
    end if;
    if not v.far_picked then
      perform private.pick_far_bosses(p_user, v_weekend, v.center);
      select * into v from public.boss_weekends w where w.user_id = p_user and w.weekend = v_weekend;
    end if;
  end if;
  return v;
end;
$$;

-- Leases up to max_areas areas around the player's castle (or p_lng, p_lat without one) that never
-- loaded, nearest first, and returns each with the source filter; areas another caller is fetching
-- come back with a null source. Nothing once the weekend's places are picked.
create function public.claim_boss_areas(p_user uuid, p_lng float8 default null, p_lat float8 default null)
returns table (area bigint, source jsonb)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  r record;
  s record;
  w public.boss_weekends;
begin
  select * into r from private.site_rules();
  select * into s from private.boss_settings();
  perform private.ensure_economy(p_user);
  w := private.boss_weekend(p_user, now(), case when p_lng is not null then private.check_position(p_lng, p_lat) end);
  if w.center is null or w.far_picked then
    return;
  end if;

  return query
  with wanted as (
    select a.area as a, a.d from private.areas_within(w.center, s.far_radius_m) a
  ),
  todo as (
    select x.a
    from wanted x
    left join public.site_areas sa on sa.area = x.a
    where sa.fetched_at is null
      and (sa.lease_until is null or sa.lease_until < now())
      and (sa.failed_at is null or sa.failed_at < now() - r.retry_after)
    order by x.d, x.a
    limit s.max_areas
  ),
  leased as (
    insert into public.site_areas as sa (area, lease_until)
    select t.a, now() + r.lease from todo t
    on conflict on constraint site_areas_pkey do update
      set lease_until = excluded.lease_until
      where sa.lease_until is null or sa.lease_until < now()
    returning sa.area
  )
  select l.area, private.source_filter() from leased l
  union all
  select x.a, null::jsonb
  from wanted x
  join public.site_areas sa on sa.area = x.a
  where sa.lease_until >= now() and sa.fetched_at is null;
end;
$$;

comment on function public.claim_boss_areas(uuid, float8, float8) is
  'Service role only. Leases the map areas around a player''s castle that never loaded, for the weekend''s boss places, and returns {area, source}; source is null for areas another caller is fetching. Nothing once the places are picked.';

-- ---------------------------------------------------------------------------
-- What the app shows
-- ---------------------------------------------------------------------------

create function private.bosses_json(p_user uuid, p_at timestamptz, p_place extensions.geometry default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  s record;
  w public.boss_weekends;
  v_tz text := private.player_time_zone(p_user);
  v_boss jsonb;
begin
  select * into s from private.boss_settings();
  w := private.boss_weekend(p_user, p_at, p_place);
  v_boss := private.boss_of(w.weekend);
  return jsonb_build_object(
    'boss', w.boss,
    'weekend', w.weekend,
    'opensAt', private.game_day_start(w.weekend, v_tz),
    'closesAt', private.game_day_start(w.weekend + 2, v_tz),
    'health', w.health,
    'attack', private.boss_attack(p_user, v_boss),
    'weakTo', v_boss ->> 'weakTo',
    'reward', private.boss_reward(p_user, s.won),
    -- Every place it will have is picked.
    'ready', w.far_picked,
    -- Nowhere to look around yet: no castle, and no place given.
    'needsPlace', w.center is null,
    'spots', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'slot', b.slot, 'kind', b.kind, 'name', b.name,
          'lng', round(extensions.st_x(b.geom)::numeric, 6), 'lat', round(extensions.st_y(b.geom)::numeric, 6),
          'distanceM', b.distance_m) order by b.slot)
      from public.boss_spots b where b.user_id = p_user and b.weekend = w.weekend), '[]'::jsonb),
    'fight', (select f.result from public.boss_fights f where f.user_id = p_user and f.weekend = w.weekend),
    'next', private.boss_of(w.weekend + 7) ->> 'id',
    'nextWeakTo', private.boss_of(w.weekend + 7) ->> 'weakTo',
    'beaten', (select count(*) from public.boss_fights f where f.user_id = p_user and f.won),
    'artifacts', private.artifacts_json(p_user),
    'rules', jsonb_build_object('strikes', s.strikes, 'grades', s.grades, 'radiusM', s.fight_radius_m,
      'accuracyM', s.accuracy_m, 'weakBonus', s.weak_bonus, 'mergePieces', s.merge_pieces, 'maxStars', s.max_stars));
end;
$$;

create function public.get_bosses(p_lng float8 default null, p_lat float8 default null)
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
  perform private.settle_marches(v_user, now());
  return private.bosses_json(v_user, now(), case when p_lng is not null then private.check_position(p_lng, p_lat) end);
end;
$$;

comment on function public.get_bosses(float8, float8) is
  'The weekend''s boss for the signed-in player: when it comes, its health and their Attack, its places, this weekend''s fight and their artifacts. ready is false while places are still being looked for (the sites Edge Function loads the map around them). The position is used only without a castle.';

-- ---------------------------------------------------------------------------
-- The fight
-- ---------------------------------------------------------------------------

create function private.fight_boss(
  p_user uuid, p_spot bigint, p_lng float8, p_lat float8, p_accuracy float8, p_strikes text[], p_request_id uuid, p_at timestamptz
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  s record;
  w public.boss_weekends;
  b public.boss_spots;
  f public.boss_fights;
  v_tz text := private.player_time_zone(p_user);
  v_boss jsonb;
  v_artifact text;
  v_away float8;
  v_attack int;
  v_damage numeric := 0;
  v_perfect boolean := true;
  v_strike text;
  v_won boolean;
  v_pieces int;
  v_reward jsonb;
  v_result jsonb;
begin
  if p_request_id is null then
    raise exception 'request id required' using errcode = '22023';
  end if;
  select * into s from private.boss_settings();
  if p_strikes is null or cardinality(p_strikes) not between 1 and s.strikes
    or exists (select 1 from unnest(p_strikes) x where x is null or not s.grades ? x) then
    raise exception 'invalid strikes' using errcode = '22023';
  end if;
  -- One fight at a time.
  perform 1 from public.player_economy e where e.user_id = p_user for update;

  select * into f from public.boss_fights x where x.user_id = p_user and x.request_id = p_request_id;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'result', f.result);
  end if;

  w := private.boss_weekend(p_user, p_at);
  if p_at < private.game_day_start(w.weekend, v_tz) or p_at >= private.game_day_start(w.weekend + 2, v_tz) then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  if exists (select 1 from public.boss_fights x where x.user_id = p_user and x.weekend = w.weekend) then
    return jsonb_build_object('ok', false, 'reason', 'fought');
  end if;
  select * into b from public.boss_spots x where x.id = p_spot and x.user_id = p_user and x.weekend = w.weekend;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;
  v_away := extensions.st_distance(b.geom::extensions.geography, private.check_position(p_lng, p_lat)::extensions.geography);
  if v_away > s.fight_radius_m + least(greatest(coalesce(p_accuracy, 0), 0), s.accuracy_m) then
    return jsonb_build_object('ok', false, 'reason', 'too_far', 'distanceM', round(v_away));
  end if;

  v_boss := private.boss_of(w.weekend);
  v_artifact := v_boss ->> 'artifact';
  v_attack := private.boss_attack(p_user, v_boss);
  -- The strikes land one after the other until the boss falls; the ones after that don't count.
  foreach v_strike in array p_strikes loop
    v_damage := v_damage + v_attack * (s.grades ->> v_strike)::numeric / s.strikes;
    v_perfect := v_perfect and v_strike = 'perfect';
    exit when v_damage >= w.health;
  end loop;
  v_won := v_damage >= w.health;
  v_pieces := case when not v_won then 0 when v_perfect then 2 else 1 end;
  v_reward := private.boss_reward(p_user, case when v_won then s.won else s.lost end);

  v_result := jsonb_build_object('boss', w.boss, 'spot', b.id, 'won', v_won, 'flawless', v_won and v_perfect,
    'attack', v_attack, 'health', w.health, 'damage', round(v_damage), 'strikes', to_jsonb(p_strikes),
    'artifact', v_artifact, 'pieces', v_pieces, 'reward', v_reward);
  insert into public.boss_fights (user_id, weekend, request_id, boss, won, result, fought_at)
  values (p_user, w.weekend, p_request_id, w.boss, v_won, v_result, p_at);
  perform private.credit(p_user, 'boss', w.weekend::text, (v_reward ->> 'gold')::numeric, (v_reward ->> 'wood')::numeric,
    (v_reward ->> 'stone')::numeric, (v_reward ->> 'crystal')::numeric, (v_reward ->> 'gems')::numeric,
    (v_reward ->> 'xp')::numeric, jsonb_build_object('boss', w.boss, 'won', v_won));
  if v_pieces > 0 then
    insert into public.player_artifacts as pa (user_id, artifact, pieces, updated_at)
    values (p_user, v_artifact, v_pieces, p_at)
    on conflict (user_id, artifact) do update set pieces = pa.pieces + excluded.pieces, updated_at = excluded.updated_at;
  end if;
  perform private.record_event(p_user, 'boss_fought', w.weekend::text, private.game_day(p_at, v_tz), p_at,
    jsonb_build_object('boss', w.boss, 'won', v_won, 'flawless', v_won and v_perfect, 'slot', b.slot,
      'attack', v_attack, 'health', w.health));
  return jsonb_build_object('ok', true, 'duplicate', false, 'result', v_result);
end;
$$;

create function public.fight_boss(
  p_spot bigint, p_lng float8, p_lat float8, p_accuracy float8, p_strikes text[], p_request_id uuid
)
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
  perform private.ensure_economy(v_user);
  perform private.settle_surge(v_user, now());
  perform private.settle_marches(v_user, now());
  v_result := private.fight_boss(v_user, p_spot, p_lng, p_lat, p_accuracy, p_strikes, p_request_id, now());
  return v_result || jsonb_build_object('economy', private.economy_json(v_user, now()), 'bosses', private.bosses_json(v_user, now()));
end;
$$;

comment on function public.fight_boss(bigint, float8, float8, float8, text[], uuid) is
  'The weekend''s one fight, at one of its places, with the strikes the player made (miss, good or perfect). Returns {ok, result} or {ok: false, reason}, with the economy and the bosses after it.';

-- Merges merge_pieces pieces into the great artifact, or makes it greater: to p_stars stars. Asking
-- again for the stars it already has is harmless, so a retry can't merge twice.
create function private.merge_artifact(p_user uuid, p_artifact text, p_stars int, p_at timestamptz)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  s record;
  pa public.player_artifacts;
begin
  if p_artifact is null or not private.artifact_settings() ? p_artifact then
    raise exception 'unknown artifact' using errcode = '22023';
  end if;
  select * into s from private.boss_settings();
  select * into pa from public.player_artifacts x where x.user_id = p_user and x.artifact = p_artifact for update;
  if not found or p_stars < 1 then
    return false;
  end if;
  if pa.stars = p_stars then
    return true;
  end if;
  if pa.stars + 1 <> p_stars or p_stars > s.max_stars or pa.pieces < s.merge_pieces then
    return false;
  end if;
  update public.player_artifacts x set pieces = x.pieces - s.merge_pieces, stars = p_stars, updated_at = p_at
  where x.user_id = p_user and x.artifact = p_artifact;
  return true;
end;
$$;

create function public.merge_artifact(p_artifact text, p_stars int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_ok boolean;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  -- A surge that's due is settled with the artifacts it was met with.
  perform private.settle_surge(v_user, now());
  v_ok := private.merge_artifact(v_user, p_artifact, p_stars, now());
  return jsonb_build_object('ok', v_ok, 'artifacts', private.artifacts_json(v_user));
end;
$$;

comment on function public.merge_artifact(text, int) is
  'Merges three pieces of an artifact into the great one, or adds a star to it. Returns {ok, artifacts}.';

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.claim_boss_areas(uuid, float8, float8) from public, anon, authenticated;
revoke all on function public.get_bosses(float8, float8) from public, anon;
revoke all on function public.fight_boss(bigint, float8, float8, float8, text[], uuid) from public, anon;
revoke all on function public.merge_artifact(text, int) from public, anon;
grant execute on function public.claim_boss_areas(uuid, float8, float8) to service_role;
grant execute on function public.get_bosses(float8, float8) to authenticated;
grant execute on function public.fight_boss(bigint, float8, float8, float8, text[], uuid) to authenticated;
grant execute on function public.merge_artifact(text, int) to authenticated;
