-- Watchtower scouts (docs/scouts.md).
--
-- A built Watchtower lets the player hire scouts and send each in one of 8
-- compass directions. A scout walks out to the Watchtower's range and back in
-- real time, and when they're back their report says what they found in that
-- 45° wedge: Mist camps (which become visible on the map), mines under the
-- Mist, and a small find of gold, sometimes a crystal. A scout can be lost in
-- the Mist: no report, no find.
--
-- Camps are now hidden until found: the raiders near home are always
-- visible, and a warband or stronghold shows once a scout found it or it's
-- inside the Watchtower's sight into the Mist (its mistSightM). A camp the
-- army is marching on, or has defeated, stays visible.

set lock_timeout = '3s';

create function private.scout_settings(
  out scouts_by_level int[],     -- Scouts at each Watchtower level (index = level).
  out cost_gold numeric,         -- Gold to hire a scout for one mission.
  out base_range_m numeric,      -- How far a scout goes at Watchtower level 1,
  out range_per_level_m numeric, --   plus this for each level above.
  out speed_kmh numeric,         -- A scout's walking speed.
  out sector_deg numeric,        -- The wedge a scout covers, centered on their direction.
  out lost_chance numeric,       -- Chance a scout is lost in the Mist.
  out find_gold_min numeric,     -- A find's gold, from min to max,
  out find_gold_max numeric,
  out find_level_growth numeric, --   × (1 + this × (Watchtower level − 1)).
  out crystal_chance numeric,    -- Chance a find holds a crystal too.
  out max_mines int              -- Mines listed in a report.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select array[1, 1, 2, 2, 3, 3, 3], 150, 1500, 250, 6, 45, 0.1, 50, 200, 0.25, 0.2, 5
$$;

comment on function private.scout_settings() is 'Watchtower scouts: placeholders until the economy sheet has them (docs/scouts.md).';

create table public.scout_missions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null,
  direction text not null check (direction in ('N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW')),
  range_m numeric not null,
  departed_at timestamptz not null,
  return_at timestamptz not null,
  cost jsonb not null,
  returned_at timestamptz null,
  result jsonb null,
  unique (user_id, request_id)
);

comment on table public.scout_missions is
  'Scouts sent from the Watchtower in a compass direction, and their reports. Written only by the scout functions; owner-readable.';
comment on column public.scout_missions.result is
  '{lost, camps [{id, kind, tier, distanceM}], mines [{subtype, name, distanceM}], found {gold, crystal}}.';

create index scout_missions_user_idx on public.scout_missions (user_id, departed_at);

revoke all on table public.scout_missions from anon, authenticated;
grant select on table public.scout_missions to authenticated;
alter table public.scout_missions enable row level security;
create policy "Players can read their own scouts" on public.scout_missions
for select to authenticated using ((select auth.uid()) = user_id);

alter table public.mist_camps add column scouted_at timestamptz null;
comment on column public.mist_camps.scouted_at is 'When a scout found the camp; until then a warband or stronghold is hidden (docs/scouts.md).';

-- Hiring a scout and their finds go through the ledger, the find once per mission.
alter table public.economy_ledger drop constraint economy_ledger_reason_check;
alter table public.economy_ledger add constraint economy_ledger_reason_check
  check (reason in ('start', 'keep_tax', 'walk', 'terrain', 'build', 'recruit', 'detour', 'surge', 'camp', 'scout'));
create unique index economy_ledger_scout_once_idx on public.economy_ledger (user_id, ref) where reason = 'scout';

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Degrees clockwise from north, from a to b (EPSG:3857: Web Mercator keeps angles).
create function private.bearing_deg(a extensions.geometry, b extensions.geometry)
returns float8
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select mod(degrees(atan2(extensions.st_x(b) - extensions.st_x(a), extensions.st_y(b) - extensions.st_y(a)))::numeric + 360, 360)::float8
$$;

create function private.direction_deg(p_direction text)
returns float8
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select 45.0 * (array_position(array['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], p_direction) - 1)
$$;

-- Whether p_point (EPSG:3857) lies in the wedge of p_direction from p_home, within p_range_m.
create function private.in_wedge(p_home extensions.geometry, p_point extensions.geometry, p_direction text, p_range_m numeric)
returns boolean
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select extensions.st_distance(p_home, p_point) / private.mercator_scale(extensions.st_y(p_home)) <= p_range_m
    and abs(mod((private.bearing_deg(p_home, p_point) - private.direction_deg(p_direction))::numeric + 540, 360) - 180)
      <= (select s.sector_deg / 2 from private.scout_settings() s)
$$;

create function private.scouts_total(p_user uuid)
returns int
language sql
stable
set search_path = ''
as $$
  select case when l.level > 0 then s.scouts_by_level[least(l.level, array_length(s.scouts_by_level, 1))] else 0 end
  from private.scout_settings() s, (select private.building_level(p_user, 'watchtower') as level) l
$$;

create function private.scout_range_m(p_user uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select s.base_range_m + s.range_per_level_m * (greatest(private.building_level(p_user, 'watchtower'), 1) - 1)
  from private.scout_settings() s
$$;

-- ---------------------------------------------------------------------------
-- Sending and coming back
-- ---------------------------------------------------------------------------

-- Sends a scout toward p_direction for p_request_id at p_at. Returns {ok: true,
-- mission} or {ok: false, reason}: needs_watchtower, no_home, no_scouts (all
-- out, with nextBackAt), or not_enough (with missing). A repeated request id
-- returns the mission with duplicate: true.
create function private.send_scout(p_user uuid, p_direction text, p_request_id uuid, p_at timestamptz)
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
  v_trip := make_interval(secs => round(2 * v_range / (s.speed_kmh * 1000 / 3600.0))::float8);
  insert into public.scout_missions (user_id, request_id, direction, range_m, departed_at, return_at, cost)
  values (p_user, p_request_id, p_direction, v_range, p_at, p_at + v_trip, v_cost)
  returning * into v_m;

  return jsonb_build_object('ok', true, 'duplicate', false, 'mission', private.scout_json(v_m));
end;
$$;

-- Brings back every scout whose return time has passed by p_at and writes their
-- report: the week's camps in their wedge (now scouted), the mines there, and a
-- find, paid once. The chances (lost, the find, a crystal) are hashes of the
-- request id, so a report never changes. Locks the economy row first.
create function private.settle_scouts(p_user uuid, p_at timestamptz)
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
    v_lost := private.unit_hash(m.request_id::text || ':lost') < s.lost_chance;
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

comment on function private.settle_scouts(uuid, timestamptz) is
  'Brings back the scouts whose return time has passed and writes their reports: camps found, mines seen, and a find.';

-- ---------------------------------------------------------------------------
-- As the app shows it
-- ---------------------------------------------------------------------------

create function private.scout_json(m public.scout_missions)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id, 'direction', m.direction, 'rangeM', m.range_m,
    'departedAt', m.departed_at, 'returnAt', m.return_at,
    'back', m.returned_at is not null, 'result', m.result)
$$;

-- {total, out (scouts away), costGold, rangeM, tripMinutes, missions: the ones
-- away, reports: the last 5 back}.
create function private.scouts_json(p_user uuid)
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
    'tripMinutes', round(2 * r.range_m / (s.speed_kmh * 1000 / 60.0)),
    'missions', coalesce((select jsonb_agg(private.scout_json(m) order by m.return_at)
      from public.scout_missions m where m.user_id = p_user and m.returned_at is null), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(x.j order by x.t desc)
      from (select private.scout_json(m) as j, m.returned_at as t
            from public.scout_missions m where m.user_id = p_user and m.returned_at is not null
            order by m.returned_at desc limit 5) x), '[]'::jsonb))
  from s, r
$$;

-- army_json as in *_army_reclaim.sql, but a warband or stronghold shows only
-- once scouted, inside the Watchtower's sight, marched on, or defeated.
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
      else 0 end as m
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
      'leadRadiusM', s.lead_radius_m, 'leadBonus', s.lead_bonus,
      'reclaimRadiusM', rs.radius_m, 'reclaimAttackPerCell', rs.attack_per_cell, 'reclaimLoss', rs.loss_share))
  from s, rs
$$;

-- ---------------------------------------------------------------------------
-- API
-- ---------------------------------------------------------------------------

-- get_kingdom now brings scouts back first, and returns the scouts too.
create or replace function public.get_kingdom(p_time_zone text default null)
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

-- get_army brings scouts back first too, so the camps they found show.
create or replace function public.get_army()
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
  perform private.settle_surge(v_user, now());
  perform private.settle_marches(v_user, now());
  perform private.ensure_camps(v_user, now());
  perform private.settle_scouts(v_user, now());
  return private.army_json(v_user, now())
    || jsonb_build_object('garrison', private.kingdom_json(v_user, now()) -> 'garrison');
end;
$$;

-- Sends a scout toward p_direction ('N', 'NE', … 'NW'). p_request_id is a UUID
-- the app makes once per tap and reuses on retries. Returns the result of
-- private.send_scout plus the scouts and the economy. Errors: 42501 when not
-- signed in, 22023 for an unknown direction or a missing request id.
create function public.send_scout(p_direction text, p_request_id uuid)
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
  v_result := private.send_scout(v_user, p_direction, p_request_id, now());
  return v_result || jsonb_build_object('scouts', private.scouts_json(v_user), 'economy', private.economy_json(v_user, now()));
end;
$$;

comment on function public.send_scout(text, uuid) is
  'Hires a scout at the Watchtower and sends them toward a compass direction, once per request id.';

-- Function privileges.
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.send_scout(text, uuid) from public, anon;
grant execute on function public.send_scout(text, uuid) to authenticated;
