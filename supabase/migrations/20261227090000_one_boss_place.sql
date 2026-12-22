-- One place for each weekend boss (docs/bosses.md).
--
-- A boss stood at up to three places around a player: one near the castle and two landmarks farther
-- out. That read as three bosses. Now it stands at one place, picked once the whole map around the
-- castle has loaded: the best landmark within 5 km, closer ones counting more, else a park, a path
-- or a street near the castle, so nobody has to live in a city.
--
-- And a win always leaves one piece of the artifact, so three pieces take three wins against the
-- same boss, about three months. A flawless win pays half again as much loot instead of a second
-- piece.

set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

drop function private.boss_settings();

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
  -- Its place: a landmark between min_m and max_m of the castle. One at max_m counts far_share less
  -- than the same one next door, and one past walk_m has to be in a busy block (busy).
  out min_m float8, out walk_m float8, out max_m float8, out far_share numeric, out busy numeric,
  -- Without such a landmark: a park, a path or a street, within near_m if there is one, else walk_m.
  out near_m float8,
  -- Places rotate: one that had a boss in the last repeat_weeks weekends counts this much.
  out repeat_weeks int, out repeat_share numeric,
  -- A castle moved farther than this gets a new place, unless the weekend's fight is over.
  out moved_m float8,
  -- Map areas leased per call, at most.
  out max_areas int,
  -- Pieces that merge, and how often one artifact can be made greater.
  out merge_pieces int, out max_stars int,
  -- What a fight pays at Keep level 1, won with perfect strikes only, won, or lost: gold, wood and
  -- stone grow per Keep level, the rest stays.
  out flawless jsonb, out won jsonb, out lost jsonb, out reward_growth numeric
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
    400.0::float8, 2500.0::float8, 5000.0::float8, 0.5, 3,
    1500.0::float8,
    3, 0.25,
    1000.0::float8,
    6,
    3, 3,
    '{"gold": 900, "wood": 12, "stone": 12, "crystal": 5, "gems": 3, "xp": 225}'::jsonb,
    '{"gold": 600, "wood": 8, "stone": 8, "crystal": 3, "gems": 2, "xp": 150}'::jsonb,
    '{"gold": 150, "wood": 0, "stone": 0, "crystal": 0, "gems": 0, "xp": 40}'::jsonb,
    1.2
$$;

comment on function private.boss_settings() is 'Weekend bosses: every number, in one place (docs/bosses.md).';

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Weekends without a fight get their one place picked again; one that was fought keeps the place
-- it was fought at.
delete from public.boss_spots b
where not exists (
  select 1 from public.boss_fights f
  where f.user_id = b.user_id and f.weekend = b.weekend and (f.result ->> 'spot')::bigint = b.id);

alter table public.boss_weekends rename column far_picked to picked;
update public.boss_weekends w set picked = false
where not exists (select 1 from public.boss_fights f where f.user_id = w.user_id and f.weekend = w.weekend);

-- Takes the check and the unique constraint on it along.
alter table public.boss_spots drop column slot;
alter table public.boss_spots add constraint boss_spots_one_a_weekend unique (user_id, weekend);

comment on table public.boss_weekends is
  'A player''s boss each weekend (its Saturday), made the first time the app asks in the week before: its health, set then, the point its place is picked around, and whether it''s picked.';
comment on table public.boss_spots is
  'Where a weekend''s boss stands for a player. kind: a site''s subtype, a detour spot''s kind, or land for a street of the player''s own.';

-- ---------------------------------------------------------------------------
-- Where
-- ---------------------------------------------------------------------------

-- As in 20261226090000_weekend_bosses.sql, and now closer places score more, and one farther than
-- an easy walk has to be somewhere people go.
create or replace function private.boss_landmarks(p_user uuid, p_weekend date, p_at extensions.geometry, p_min_m float8, p_max_m float8)
returns table (kind text, name text, geom extensions.geometry, distance_m float8, score numeric)
language sql
stable
set search_path = ''
as $$
  with k as (
    select s.repeat_weeks, s.repeat_share, s.walk_m, s.max_m, s.far_share, s.busy, m.c, private.mercator_scale(extensions.st_y(m.c)) as k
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
    from near n join blocks b on b.block = n.block cross join k
    where n.m between p_min_m and p_max_m and (n.m <= k.walk_m or b.crowd >= k.busy)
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
          then k.repeat_share else 1 end
        * (1 - k.far_share * least(b.m / k.max_m, 1))::numeric as score) x
  order by x.score desc, b.id
$$;

-- Gives the weekend its one place: the best landmark, else a park or a square, else a path or a
-- street, else a street of the player's own. Call it once the map within max_m has loaded.
create function private.pick_boss_place(p_user uuid, p_weekend date, p_at extensions.geometry)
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

  select l.kind, l.name, l.geom, l.distance_m into v
  from private.boss_landmarks(p_user, p_weekend, p_at, s.min_m, s.max_m) l limit 1;
  if not found then
    select sp.kind, sp.name, sp.geom, d.m as distance_m into v
    from public.detour_spots sp
    cross join lateral (select extensions.st_distance(extensions.st_transform(sp.geom, 3857), v_c) / v_k as m) d
    where sp.geom operator(extensions.&&) extensions.st_transform(extensions.st_expand(v_c, s.walk_m * v_k), 4326)
      and d.m between s.min_m and s.walk_m
    order by d.m > s.near_m, array_position(array['park', 'square', 'place', 'path', 'street'], sp.kind) nulls last,
      sp.name is null, private.unit_hash('boss' || p_user::text || p_weekend::text || sp.id::text), sp.id
    limit 1;
  end if;
  if not found then
    select 'land'::text as kind, null::text as name, extensions.st_transform(x.g, 4326) as geom, x.m as distance_m into v
    from (
      select cc.cell, e.g, extensions.st_distance(e.g, v_c) / v_k as m
      from public.claimed_cells cc
      cross join lateral (select extensions.st_centroid(private.cell_envelope(cc.cell)) as g) e
      where cc.user_id = p_user
    ) x
    where x.m <= s.near_m
    order by x.m < s.min_m, private.unit_hash('boss' || p_weekend::text || x.cell::text), x.cell
    limit 1;
  end if;
  if found then
    insert into public.boss_spots (user_id, weekend, kind, name, geom, distance_m)
    values (p_user, p_weekend, v.kind, v.name, v.geom, round(v.distance_m))
    on conflict do nothing;
  end if;
end;
$$;

-- As before, with the one place.
create or replace function private.boss_weekend(p_user uuid, p_at timestamptz, p_place extensions.geometry default null)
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
    update public.boss_weekends w set center = v_center, picked = false
    where w.user_id = p_user and w.weekend = v_weekend
    returning * into v;
  end if;

  if v.center is not null
    and not exists (select 1 from public.boss_spots b where b.user_id = p_user and b.weekend = v_weekend)
    and private.areas_ready(v.center, s.max_m) then
    perform private.pick_boss_place(p_user, v_weekend, v.center);
    update public.boss_weekends w set picked = true where w.user_id = p_user and w.weekend = v_weekend
    returning * into v;
  end if;
  return v;
end;
$$;

drop function private.pick_near_boss(uuid, date, extensions.geometry);
drop function private.pick_far_bosses(uuid, date, extensions.geometry);

create or replace function public.claim_boss_areas(p_user uuid, p_lng float8 default null, p_lat float8 default null)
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
  if w.center is null or w.picked then
    return;
  end if;

  return query
  with wanted as (
    select a.area as a, a.d from private.areas_within(w.center, s.max_m) a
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
  'Service role only. Leases the map areas around a player''s castle that never loaded, for the weekend''s boss, and returns {area, source}; source is null for areas another caller is fetching. Nothing once its place is picked.';

-- ---------------------------------------------------------------------------
-- What the app shows, and the fight
-- ---------------------------------------------------------------------------

create or replace function private.bosses_json(p_user uuid, p_at timestamptz, p_place extensions.geometry default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  s record;
  w public.boss_weekends;
  v_tz text := private.player_time_zone(p_user);
  v_boss jsonb;
  v_spot jsonb;
begin
  select * into s from private.boss_settings();
  w := private.boss_weekend(p_user, p_at, p_place);
  v_boss := private.boss_of(w.weekend);
  select jsonb_build_object('id', b.id, 'slot', 1, 'kind', b.kind, 'name', b.name,
      'lng', round(extensions.st_x(b.geom)::numeric, 6), 'lat', round(extensions.st_y(b.geom)::numeric, 6),
      'distanceM', b.distance_m) into v_spot
  from public.boss_spots b where b.user_id = p_user and b.weekend = w.weekend;
  return jsonb_build_object(
    'boss', w.boss,
    'weekend', w.weekend,
    'opensAt', private.game_day_start(w.weekend, v_tz),
    'closesAt', private.game_day_start(w.weekend + 2, v_tz),
    'health', w.health,
    'attack', private.boss_attack(p_user, v_boss),
    'weakTo', v_boss ->> 'weakTo',
    'reward', private.boss_reward(p_user, s.won),
    -- The map around it has loaded, so its place is picked.
    'ready', w.picked,
    -- Nowhere to look around yet: no castle, and no place given.
    'needsPlace', w.center is null,
    'spot', v_spot,
    -- For app versions from when a boss had up to three places.
    'spots', case when v_spot is null then '[]'::jsonb else jsonb_build_array(v_spot) end,
    'fight', (select f.result from public.boss_fights f where f.user_id = p_user and f.weekend = w.weekend),
    'next', private.boss_of(w.weekend + 7) ->> 'id',
    'nextWeakTo', private.boss_of(w.weekend + 7) ->> 'weakTo',
    'beaten', (select count(*) from public.boss_fights f where f.user_id = p_user and f.won),
    'artifacts', private.artifacts_json(p_user),
    'rules', jsonb_build_object('strikes', s.strikes, 'grades', s.grades, 'radiusM', s.fight_radius_m,
      'accuracyM', s.accuracy_m, 'weakBonus', s.weak_bonus, 'mergePieces', s.merge_pieces, 'maxStars', s.max_stars));
end;
$$;

comment on function public.get_bosses(float8, float8) is
  'The weekend''s boss for the signed-in player: when it comes, its health and their Attack, its place, this weekend''s fight and their artifacts. ready is false while its place is still being looked for (the sites Edge Function loads the map around the castle). The position is used only without a castle.';

create or replace function private.fight_boss(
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
  v_pieces := case when v_won then 1 else 0 end;
  v_reward := private.boss_reward(p_user, case when not v_won then s.lost when v_perfect then s.flawless else s.won end);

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
    jsonb_build_object('boss', w.boss, 'won', v_won, 'flawless', v_won and v_perfect, 'kind', b.kind,
      'attack', v_attack, 'health', w.health));
  return jsonb_build_object('ok', true, 'duplicate', false, 'result', v_result);
end;
$$;

comment on function public.fight_boss(bigint, float8, float8, float8, text[], uuid) is
  'The weekend''s one fight, at the boss''s place, with the strikes the player made (miss, good or perfect). Returns {ok, result} or {ok: false, reason}, with the economy and the bosses after it.';

revoke all on all functions in schema private from public, anon, authenticated;
