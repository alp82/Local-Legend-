-- Scouts go 1 km, scout each direction once a week, and the app hears when one
-- is back (docs/scouts.md).
--
-- Range: every scout walks 1 km out and back, whatever the Watchtower's level
-- (its level still brings more scouts and bigger finds).
--
-- One trip per direction a week: once a scout is sent toward a direction, that
-- direction can't be scouted again for 7 days from the departure; nothing new
-- turns up that way sooner. A scout lost in the Mist saw nothing, so their
-- direction opens again when they're lost (at their return time).
--
-- News: public.get_news() now settles the scouts first and lists the ones back
-- in the last 7 days with their reports, so the app can show each report once.
-- It also says when the next scout away is due back, so the app can look then.

set lock_timeout = '3s';

create or replace function private.scout_settings(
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
  select array[1, 1, 2, 2, 3, 3, 3], 150, 1000, 0, 6, 45, 0.1, 50, 200, 0.25, 0.2, 5
$$;

-- How long a direction stays scouted.
create function private.scout_direction_days()
returns int
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 7
$$;

comment on function private.scout_direction_days() is 'Days a direction stays scouted after a scout is sent that way: a placeholder (docs/scouts.md).';

-- The directions scouted recently: {direction: when it opens again}. A scout
-- lost in the Mist doesn't count.
create function private.scouted_directions(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(x.direction, x.until), '{}'::jsonb)
  from (
    select m.direction, max(m.departed_at) + make_interval(days => private.scout_direction_days()) as until
    from public.scout_missions m
    where m.user_id = p_user
      and m.departed_at > p_at - make_interval(days => private.scout_direction_days())
      and coalesce((m.result ->> 'lost')::boolean, false) = false
    group by m.direction
  ) x
$$;

comment on function private.scouted_directions(uuid, timestamptz) is
  'The directions a scout was sent in the last scout_direction_days() (lost scouts aside), with when each opens again.';

-- As in 20261205090000_heroes.sql, except where marked: a direction scouted this week is refused.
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
  v_until text;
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
  -- New: one scout per direction a week.
  v_until := private.scouted_directions(p_user, p_at) ->> p_direction;
  if v_until is not null then
    return jsonb_build_object('ok', false, 'reason', 'scouted', 'until', v_until::timestamptz);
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

-- As in 20261205090000_heroes.sql, except where marked: the directions scouted this week.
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
    -- New.
    'scouted', private.scouted_directions(p_user, now()),
    'missions', coalesce((select jsonb_agg(private.scout_json(m) order by m.return_at)
      from public.scout_missions m where m.user_id = p_user and m.returned_at is null), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(x.j order by x.t desc)
      from (select private.scout_json(m) as j, m.returned_at as t
            from public.scout_missions m where m.user_id = p_user and m.returned_at is not null
            order by m.returned_at desc limit 5) x), '[]'::jsonb))
  from s, r
$$;

-- As in 20261208090000_mine_capture.sql, plus the scouts: settled first, then
-- {scouts: [the missions back in the last 7 days, with their reports],
-- nextScoutBackAt: when the next scout away is due, or null}.
create or replace function public.get_news()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_since timestamptz := now() - interval '7 days';
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  perform private.settle_scouts(v_user, now());
  return jsonb_build_object(
    'mines', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', si.id, 'subtype', si.subtype, 'name', si.name,
          'lat', round(extensions.st_y(si.geom)::numeric, 7), 'lng', round(extensions.st_x(si.geom)::numeric, 7),
          'at', cc.first_claimed_at,
          'reward', (select jsonb_build_object('gold', l.gold, 'wood', l.wood, 'stone', l.stone, 'xp', l.xp)
                     from public.economy_ledger l
                     where l.user_id = v_user and l.reason = 'mine' and l.ref = si.id))
        order by cc.first_claimed_at, si.id)
      from public.claimed_cells cc
      join public.sites si on si.cell = cc.cell and si.kind = 'mine'
      where cc.user_id = v_user and cc.first_claimed_at > v_since), '[]'::jsonb),
    'chests', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', o.id, 'name', o.name, 'rewardKind', o.reward_kind, 'reward', o.reward, 'xp', o.xp,
          'at', o.collected_at)
        order by o.collected_at, o.id)
      from public.detour_offers o
      where o.user_id = v_user and o.collected_at > v_since), '[]'::jsonb),
    'scouts', coalesce((
      select jsonb_agg(private.scout_json(m) || jsonb_build_object('at', m.return_at) order by m.return_at, m.id)
      from public.scout_missions m
      where m.user_id = v_user and m.returned_at is not null and m.return_at > v_since), '[]'::jsonb),
    'nextScoutBackAt', (select min(m.return_at) from public.scout_missions m
                        where m.user_id = v_user and m.returned_at is null));
end;
$$;

comment on function public.get_news() is
  'The mines that came onto the caller''s land, the chests they opened and the scouts back in the last 7 days, for the app to announce once.';

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.get_news() from public, anon;
grant execute on function public.get_news() to authenticated;
