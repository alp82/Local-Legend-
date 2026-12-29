-- Weekend bosses fight back (docs/bosses.md).
--
-- A boss had 60 to 85% of the player's Attack as health and a perfect strike did 30% of that Attack,
-- so two or three strikes were enough. Now it has more health, a fight is eight strikes, no strike
-- takes more than a fifth of the boss's health, a missed one does nothing, and every strike that
-- isn't perfect costs units at home: the farther off it was, the more.
--
-- The app says which fight it shows (p_fight). One that doesn't say gets the fight it knows: five
-- strikes and no losses, against the same boss.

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
  -- The fight, by version (private.boss_fight_rules): this many strikes, each doing a share of the
  -- player's Attack times how well it landed, up to maxShare of the boss's health. losses: how many
  -- in a thousand of the units at home a strike costs, by how far off it was.
  out fights jsonb,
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
    100, 1.35, 1.2, 0.85, 0.05, 3,
    40, 10, 0.5,
    '{"1": {"strikes": 5, "grades": {"miss": 0.5, "good": 1, "perfect": 1.5}},
      "2": {"strikes": 8, "grades": {"miss": 0, "graze": 0.5, "good": 1, "perfect": 1.5}, "maxShare": 0.2,
            "losses": {"miss": 50, "graze": 25, "good": 10, "perfect": 0}}}'::jsonb,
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

-- The rules of a fight: version 2 is today's, 1 the one before it.
create function private.boss_fight_rules(p_fight int)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select s.fights -> least(greatest(coalesce(p_fight, 1), 1), 2)::text from private.boss_settings() s
$$;

-- ---------------------------------------------------------------------------
-- What a fight costs
-- ---------------------------------------------------------------------------

-- The units at home a boss can hurt: all but the ones that are never lost in a fight (Archers),
-- weakest first.
create function private.boss_at_risk(p_user uuid)
returns table (unit text, count int, place bigint)
language sql
stable
set search_path = ''
as $$
  select g.unit, g.count, row_number() over (order by (t.t ->> 'attack')::numeric, g.unit)
  from public.player_garrison g
    cross join private.camp_settings() c
    cross join lateral (select private.troop(g.unit) as t) t
  where g.user_id = p_user and g.count > 0 and t.t is not null and not t.t ->> 'id' = any (c.never_lost)
$$;

-- The units p_permille in a thousand comes to, rounded, each kind giving its share and the weakest
-- what's left over: {"pikeman": 3, …}. The app counts the same total as the strikes land
-- (unitsLost in mobile/src/lib/bosses.ts).
create function private.boss_losses(p_user uuid, p_permille int)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with r as (select * from private.boss_at_risk(p_user)),
  t as (select sum(r.count)::int as units, (sum(r.count)::int * least(greatest(p_permille, 0), 1000) + 500) / 1000 as lost from r),
  shares as (
    select r.unit, r.place, floor(r.count::numeric * t.lost / t.units)::int as n, t.lost from r cross join t
  ),
  spread as (
    select s.unit, s.n + case when s.place <= s.lost - sum(s.n) over () then 1 else 0 end as n from shares s
  )
  select coalesce(jsonb_object_agg(x.unit, x.n) filter (where x.n > 0), '{}'::jsonb) from spread x
$$;

comment on function private.boss_losses(uuid, int) is 'The units a boss fight costs, by what its strikes add up to in a thousand (docs/bosses.md).';

-- ---------------------------------------------------------------------------
-- The weekend and the fight
-- ---------------------------------------------------------------------------

drop function public.get_bosses(float8, float8);
drop function private.bosses_json(uuid, timestamptz, extensions.geometry);

-- As in 20261227090000_one_boss_place.sql, with the rules of the fight the app shows.
create function private.bosses_json(p_user uuid, p_at timestamptz, p_place extensions.geometry default null, p_fight int default 1)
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
    -- Units at home that a strike can cost.
    'atRisk', (select coalesce(sum(r.count), 0) from private.boss_at_risk(p_user) r),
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
    'rules', private.boss_fight_rules(p_fight) || jsonb_build_object('radiusM', s.fight_radius_m,
      'accuracyM', s.accuracy_m, 'weakBonus', s.weak_bonus, 'mergePieces', s.merge_pieces, 'maxStars', s.max_stars));
end;
$$;

create function public.get_bosses(p_lng float8 default null, p_lat float8 default null, p_fight int default 1)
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
  return private.bosses_json(v_user, now(), case when p_lng is not null then private.check_position(p_lng, p_lat) end, p_fight);
end;
$$;

comment on function public.get_bosses(float8, float8, int) is
  'The weekend''s boss for the signed-in player: when it comes, its health and their Attack, its place, this weekend''s fight and their artifacts. ready is false while its place is still being looked for (the sites Edge Function loads the map around the castle). The position is used only without a castle. p_fight is the fight the app shows: 2 is today''s, and 1 is for older apps.';

drop function public.fight_boss(bigint, float8, float8, float8, text[], uuid);
drop function private.fight_boss(uuid, bigint, float8, float8, float8, text[], uuid, timestamptz);

-- As in 20261227090000_one_boss_place.sql, with units lost.
create function private.fight_boss(
  p_user uuid, p_spot bigint, p_lng float8, p_lat float8, p_accuracy float8, p_strikes text[], p_request_id uuid, p_at timestamptz,
  p_fight int default 1
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  s record;
  r jsonb := private.boss_fight_rules(p_fight);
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
  v_permille int := 0;
  v_lost jsonb;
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
  if p_strikes is null or cardinality(p_strikes) not between 1 and (r ->> 'strikes')::int
    or exists (select 1 from unnest(p_strikes) x where x is null or not r -> 'grades' ? x) then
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
    v_damage := v_damage + least(v_attack * (r -> 'grades' ->> v_strike)::numeric / (r ->> 'strikes')::int,
      w.health * coalesce((r ->> 'maxShare')::numeric, 1));
    v_permille := v_permille + coalesce((r -> 'losses' ->> v_strike)::int, 0);
    v_perfect := v_perfect and v_strike = 'perfect';
    exit when v_damage >= w.health;
  end loop;
  v_won := v_damage >= w.health;
  -- What the strikes cost, win or lose.
  v_lost := private.boss_losses(p_user, v_permille);
  update public.player_garrison g set count = g.count - (v_lost ->> g.unit)::int, updated_at = p_at
  where g.user_id = p_user and v_lost ? g.unit;
  v_pieces := case when v_won then 1 else 0 end;
  v_reward := private.boss_reward(p_user, case when not v_won then s.lost when v_perfect then s.flawless else s.won end);

  v_result := jsonb_build_object('boss', w.boss, 'spot', b.id, 'won', v_won, 'flawless', v_won and v_perfect,
    'attack', v_attack, 'health', w.health, 'damage', round(v_damage), 'strikes', to_jsonb(p_strikes),
    'artifact', v_artifact, 'pieces', v_pieces, 'reward', v_reward, 'lost', v_lost);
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
      'attack', v_attack, 'health', w.health, 'fight', least(greatest(p_fight, 1), 2),
      'lost', (select coalesce(sum(l.value::int), 0) from jsonb_each_text(v_lost) l)));
  return jsonb_build_object('ok', true, 'duplicate', false, 'result', v_result);
end;
$$;

create function public.fight_boss(
  p_spot bigint, p_lng float8, p_lat float8, p_accuracy float8, p_strikes text[], p_request_id uuid,
  p_fight int default 1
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
  v_result := private.fight_boss(v_user, p_spot, p_lng, p_lat, p_accuracy, p_strikes, p_request_id, now(), p_fight);
  return v_result || jsonb_build_object('economy', private.economy_json(v_user, now()), 'bosses', private.bosses_json(v_user, now(), null, p_fight));
end;
$$;

comment on function public.fight_boss(bigint, float8, float8, float8, text[], uuid, int) is
  'The weekend''s one fight, at the boss''s place, with the strikes the player made (miss, graze, good or perfect) and the units they cost. Returns {ok, result} or {ok: false, reason}, with the economy and the bosses after it. p_fight as in get_bosses.';

revoke all on function public.get_bosses(float8, float8, int) from public, anon;
revoke all on function public.fight_boss(bigint, float8, float8, float8, text[], uuid, int) from public, anon;
grant execute on function public.get_bosses(float8, float8, int) to authenticated;
grant execute on function public.fight_boss(bigint, float8, float8, float8, text[], uuid, int) to authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The bosses already on their way
-- ---------------------------------------------------------------------------

-- Health is set when a weekend is made, so the ones still to come get theirs again. A weekend
-- that's on keeps the boss as it was announced.
update public.boss_weekends w set health = private.boss_health(w.user_id, w.boss)
where w.weekend > current_date
  and not exists (select 1 from public.boss_fights f where f.user_id = w.user_id and f.weekend = w.weekend);
