-- Mist camps: enemies camped in the Mist around the player's realm, and the
-- marches that raid them (docs/camps.md).
--
-- Each game week up to three camps appear on unclaimed land around home, at the
-- same public, walkable spots detour offers use: Mist raiders nearby, an orc
-- warband further out, and a Mist stronghold furthest. Their Defense and loot
-- grow with the Keep. The player sends units from the garrison; they march in
-- real time at the slowest unit's speed, fight on arrival (Attack against
-- Defense, no fight on screen), and the survivors march home the same way.
-- Units on a march aren't in the garrison, so they don't defend against a
-- surge. Walking within 100 m of the camp while the army marches there adds
-- +25% Attack ("lead the charge").
--
-- The server owns every timer. Nothing runs in the background: a march is
-- settled (fought, then home) by the next call that looks at the kingdom, and
-- by the surge, which first brings home every march that returned before the
-- surge was due.

set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- Settings (none of these are in the economy sheet yet)
-- ---------------------------------------------------------------------------

create function private.camp_settings(
  out tiers jsonb,                 -- One camp a week per tier: kind, distance from home, Defense and loot at Keep 1.
  out keep_defense_growth numeric, -- Defense × (1 + this × (Keep level − 1)).
  out keep_loot_growth numeric,    -- Loot × (1 + this × (Keep level − 1)).
  out spot_kinds text[],           -- Detour spot kinds a camp can stand on.
  out min_apart_m numeric,         -- Camps of the same week stand at least this far apart.
  out unit_speed_kmh jsonb,        -- Marching speed by unit; an army marches at its slowest unit's.
  out win_loss_scale numeric,      -- A won fight loses this × (Defense ÷ Attack)² of each unit sent,
  out win_loss_min numeric,        --   at least this share
  out win_loss_max numeric,        --   and at most this share.
  out defeat_loss numeric,         -- A lost fight loses this share of each unit sent.
  out never_lost text[],           -- Units never lost in a fight (Archers: "From the walls").
  out lead_radius_m numeric,       -- Walking this close to the camp during the march leads the charge
  out lead_bonus numeric           --   for this much more Attack.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select
    '[{"tier": 1, "kind": "raiders", "minM": 300, "maxM": 900, "defense": 45,
       "loot": {"gold": 400, "wood": 5, "stone": 5, "crystal": 0, "gems": 0, "xp": 40}},
      {"tier": 2, "kind": "warband", "minM": 700, "maxM": 1600, "defense": 150,
       "loot": {"gold": 900, "wood": 12, "stone": 12, "crystal": 1, "gems": 0, "xp": 90}},
      {"tier": 3, "kind": "stronghold", "minM": 1200, "maxM": 2500, "defense": 400,
       "loot": {"gold": 2000, "wood": 25, "stone": 25, "crystal": 3, "gems": 1, "xp": 200}}]'::jsonb,
    0.4, 0.25,
    array['place', 'park', 'square', 'path'],
    250,
    '{"pikeman": 4, "archer": 4, "knight": 8, "battlemage": 4, "angel": 12}'::jsonb,
    0.25, 0.03, 0.25, 0.35,
    array['archer'],
    100, 0.25
$$;

comment on function private.camp_settings() is 'Mist camps and marches: placeholders until the economy sheet has them (docs/camps.md).';

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.mist_camps (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  week date not null,
  tier int not null,
  kind text not null,
  spot_id bigint null,
  spot_kind text null,
  spot_subtype text null,
  name text null,
  geom extensions.geometry(point, 4326) not null,
  distance_m numeric not null,
  defense numeric not null,
  loot jsonb not null,
  created_at timestamptz not null default now(),
  defeated_at timestamptz null,
  unique (user_id, week, tier)
);

comment on table public.mist_camps is
  'Enemy camps in the Mist around a player''s home, one per tier and game week (the week''s Monday). Written only by the camp functions; owner-readable.';

create table public.marches (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null,
  camp_id bigint not null references public.mist_camps (id) on delete cascade,
  units jsonb not null,
  attack numeric not null,
  departed_at timestamptz not null,
  arrive_at timestamptz not null,
  return_at timestamptz not null,
  fought_at timestamptz null,
  result jsonb null,
  returned_at timestamptz null,
  unique (user_id, request_id)
);

comment on table public.marches is
  'Armies sent against Mist camps: the units sent, their Attack, the march times, the fight''s result, and when the survivors came home. One march out per player.';
comment on column public.marches.result is
  '{won, attack (with the lead bonus), defense, led, lossShare, lost {unit: n}, loot or null}.';

create unique index marches_one_out_idx on public.marches (user_id) where returned_at is null;
create index marches_user_idx on public.marches (user_id, departed_at);

revoke all on table public.mist_camps, public.marches from anon, authenticated;
grant select on table public.mist_camps, public.marches to authenticated;

alter table public.mist_camps enable row level security;
alter table public.marches enable row level security;

create policy "Players can read their own camps" on public.mist_camps
for select to authenticated using ((select auth.uid()) = user_id);

create policy "Players can read their own marches" on public.marches
for select to authenticated using ((select auth.uid()) = user_id);

-- Loot is paid once per march.
alter table public.economy_ledger drop constraint economy_ledger_reason_check;
alter table public.economy_ledger add constraint economy_ledger_reason_check
  check (reason in ('start', 'keep_tax', 'walk', 'terrain', 'build', 'recruit', 'detour', 'surge', 'camp'));
create unique index economy_ledger_camp_once_idx on public.economy_ledger (user_id, ref) where reason = 'camp';

-- ---------------------------------------------------------------------------
-- Camps
-- ---------------------------------------------------------------------------

-- The center of the player's home cell (EPSG:3857), or null before they claim land.
create function private.home_point(p_user uuid)
returns extensions.geometry
language sql
stable
set search_path = ''
as $$
  select extensions.st_centroid(private.cell_envelope(private.home_cell(p_user)))
$$;

-- Places this week's missing camps, one per tier, at detour spots on unclaimed
-- land within the tier's distance from home, at least min_apart_m from the
-- week's other camps. Among the spots that fit, the choice is a per-player,
-- per-week hash, so every player gets their own camps and they change weekly.
-- A tier with no spot that fits has no camp that week. Needs a home.
create function private.ensure_camps(p_user uuid, p_at timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  s record;
  v_week date := private.game_week(private.game_day(p_at, private.player_time_zone(p_user)));
  v_home extensions.geometry := private.home_point(p_user);
  v_k float8;
  v_keep int;
  v_zoom int := (select r.cell_zoom from private.claim_rules() r);
  t jsonb;
  v_spot record;
  v_d numeric;
  v_l numeric;
begin
  if v_home is null then
    return;
  end if;
  select * into s from private.camp_settings();
  v_k := private.mercator_scale(extensions.st_y(v_home));
  v_keep := private.keep_level(p_user);
  v_d := 1 + s.keep_defense_growth * (greatest(v_keep, 1) - 1);
  v_l := 1 + s.keep_loot_growth * (greatest(v_keep, 1) - 1);

  for t in select value from jsonb_array_elements(s.tiers) order by (value ->> 'tier')::int loop
    continue when exists (
      select 1 from public.mist_camps c where c.user_id = p_user and c.week = v_week and c.tier = (t ->> 'tier')::int);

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
        where c.user_id = p_user and c.week = v_week
          and extensions.st_distance(extensions.st_transform(c.geom, 3857), extensions.st_transform(sp.geom, 3857))
            < s.min_apart_m * v_k)
    order by private.unit_hash(p_user::text || v_week::text || (t ->> 'tier') || sp.id::text), sp.id
    limit 1;

    continue when not found;

    insert into public.mist_camps (user_id, week, tier, kind, spot_id, spot_kind, spot_subtype, name, geom,
      distance_m, defense, loot, created_at)
    values (p_user, v_week, (t ->> 'tier')::int, t ->> 'kind', v_spot.id, v_spot.kind, v_spot.subtype, v_spot.name,
      v_spot.geom, round(v_spot.dist_m::numeric), round((t ->> 'defense')::numeric * v_d),
      jsonb_build_object(
        'gold', round((t -> 'loot' ->> 'gold')::numeric * v_l, -1),
        'wood', round((t -> 'loot' ->> 'wood')::numeric * v_l),
        'stone', round((t -> 'loot' ->> 'stone')::numeric * v_l),
        'crystal', round((t -> 'loot' ->> 'crystal')::numeric * v_l),
        'gems', round((t -> 'loot' ->> 'gems')::numeric * v_l),
        'xp', round((t -> 'loot' ->> 'xp')::numeric * v_l)),
      p_at)
    on conflict (user_id, week, tier) do nothing;
  end loop;
end;
$$;

comment on function private.ensure_camps(uuid, timestamptz) is
  'Places the week''s missing Mist camps around the player''s home, one per tier, at unclaimed detour spots.';

-- ---------------------------------------------------------------------------
-- Marches
-- ---------------------------------------------------------------------------

-- Fights one march's battle at its arrival: Attack (+ the lead bonus when the
-- player walked near the camp during the march) against the camp's Defense.
-- A win pays the loot once and defeats the camp. Either way, units are lost
-- (never the never_lost ones). Does nothing for a march already fought.
create function private.fight(p_march bigint)
returns void
language plpgsql
set search_path = ''
as $$
declare
  s record;
  m public.marches;
  c public.mist_camps;
  v_k float8;
  v_led boolean;
  v_attack numeric;
  v_won boolean;
  v_share numeric;
  v_lost jsonb;
  v_loot jsonb;
begin
  select * into m from public.marches where id = p_march;
  if not found or m.fought_at is not null then
    return;
  end if;
  select * into s from private.camp_settings();
  select * into c from public.mist_camps where id = m.camp_id;

  v_k := private.mercator_scale(extensions.st_y(extensions.st_transform(c.geom, 3857)));
  v_led := exists (
    select 1 from public.walk_points w
    where w.user_id = m.user_id
      and w.recorded_at between m.departed_at and m.arrive_at
      and extensions.st_dwithin(extensions.st_transform(w.geom, 3857), extensions.st_transform(c.geom, 3857),
        s.lead_radius_m * v_k));
  v_attack := round(m.attack * (1 + case when v_led then s.lead_bonus else 0 end), 2);
  v_won := c.defeated_at is null and v_attack >= c.defense;
  v_share := case when v_won
    then least(s.win_loss_max, greatest(s.win_loss_min, s.win_loss_scale * (c.defense / greatest(v_attack, 1)) ^ 2))
    else s.defeat_loss end;

  select coalesce(jsonb_object_agg(u.key, case when u.key = any (s.never_lost) then 0
      else floor(u.value::int * v_share)::int end), '{}'::jsonb)
  into v_lost
  from jsonb_each_text(m.units) u;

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
end;
$$;

-- Settles the player's marches up to p_at: fights every battle that has
-- arrived, then brings home every army whose return time has passed (the
-- survivors rejoin the garrison). Locks the player's economy row first.
create function private.settle_marches(p_user uuid, p_at timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  m record;
begin
  perform private.ensure_economy(p_user);
  for m in
    select id from public.marches
    where user_id = p_user and fought_at is null and arrive_at <= p_at
    order by arrive_at
  loop
    perform private.fight(m.id);
  end loop;

  for m in
    select * from public.marches
    where user_id = p_user and returned_at is null and fought_at is not null and return_at <= p_at
    order by return_at
  loop
    insert into public.player_garrison as g (user_id, unit, count, updated_at)
    select p_user, u.key, u.value::int - coalesce((m.result -> 'lost' ->> u.key)::int, 0), m.return_at
    from jsonb_each_text(m.units) u
    where u.value::int - coalesce((m.result -> 'lost' ->> u.key)::int, 0) > 0
    on conflict (user_id, unit) do update set count = g.count + excluded.count, updated_at = excluded.updated_at;
    update public.marches set returned_at = m.return_at where id = m.id;
  end loop;
end;
$$;

comment on function private.settle_marches(uuid, timestamptz) is
  'Fights every march that has reached its camp by p_at, and brings home every army whose return time has passed.';

-- Sends p_units ({unit: count}) from the garrison against the player's camp
-- p_camp for p_request_id at p_at. Returns {ok: true, march} or {ok: false,
-- reason}: no_camp (not this week's, or not theirs), camp_defeated,
-- army_away (one march at a time), no_units, or not_enough_units (with
-- available). A repeated request id returns the march with duplicate: true.
create function private.send_army(p_user uuid, p_camp bigint, p_units jsonb, p_request_id uuid, p_at timestamptz)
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

  v_travel := make_interval(secs => round(c.distance_m / (v_speed * 1000 / 3600.0))::float8);
  insert into public.marches (user_id, request_id, camp_id, units, attack, departed_at, arrive_at, return_at)
  values (p_user, p_request_id, c.id,
    (select jsonb_object_agg(key, (value #>> '{}')::int) from jsonb_each(p_units) where (value #>> '{}')::int > 0),
    v_attack, p_at, p_at + v_travel, p_at + 2 * v_travel)
  returning * into v_march;

  return jsonb_build_object('ok', true, 'duplicate', false, 'march', private.march_json(v_march));
end;
$$;

-- ---------------------------------------------------------------------------
-- As the app shows it
-- ---------------------------------------------------------------------------

create function private.march_json(m public.marches)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id, 'campId', m.camp_id, 'units', m.units, 'attack', m.attack,
    'departedAt', m.departed_at, 'arriveAt', m.arrive_at, 'returnAt', m.return_at,
    'status', case when m.returned_at is not null then 'home' when m.fought_at is not null then 'returning' else 'marching' end,
    'result', m.result)
$$;

-- {camps: this week's camps, march: the latest march or null, away: units on
-- the march, rules: what the app needs to preview a march}. Distances are
-- from home; lat and lng are the camp's.
create function private.army_json(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with s as (
    select * from private.camp_settings()
  ),
  w as (
    select private.game_week(private.game_day(p_at, private.player_time_zone(p_user))) as week
  )
  select jsonb_build_object(
    'camps', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', c.id, 'tier', c.tier, 'kind', c.kind, 'name', c.name, 'spotKind', c.spot_kind,
          'spotSubtype', c.spot_subtype,
          'lat', extensions.st_y(c.geom), 'lng', extensions.st_x(c.geom),
          'distanceM', c.distance_m, 'defense', c.defense, 'loot', c.loot,
          'defeated', c.defeated_at is not null,
          'targeted', exists (select 1 from public.marches m where m.camp_id = c.id and m.returned_at is null))
        order by c.tier)
      from public.mist_camps c, w
      where c.user_id = p_user and c.week = w.week), '[]'::jsonb),
    'march', (select private.march_json(m) from public.marches m where m.user_id = p_user
              order by m.departed_at desc, m.id desc limit 1),
    'away', coalesce((select m.units from public.marches m where m.user_id = p_user and m.returned_at is null), '{}'::jsonb),
    'rules', jsonb_build_object(
      'unitSpeedKmh', s.unit_speed_kmh, 'winLossScale', s.win_loss_scale, 'winLossMin', s.win_loss_min,
      'winLossMax', s.win_loss_max, 'defeatLoss', s.defeat_loss, 'neverLost', to_jsonb(s.never_lost),
      'leadRadiusM', s.lead_radius_m, 'leadBonus', s.lead_bonus))
  from s
$$;

-- ---------------------------------------------------------------------------
-- The surge brings armies home first
-- ---------------------------------------------------------------------------

-- As in *_mist_surge.sql, but before resolving a week it settles the player's
-- marches up to the surge's due time: an army back before Sunday night's
-- surge defends, and one still out doesn't.
create or replace function private.settle_surge(p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v public.player_economy := private.ensure_economy(p_user);
  v_week date := private.game_week(private.game_day(p_at, v.time_zone)) - 7;
begin
  perform private.fix_homes(p_user);
  if exists (select 1 from public.surge_results r where r.user_id = p_user and r.week = v_week) then
    return null;
  end if;
  perform private.settle_marches(p_user, least(p_at, private.game_day_start(v_week + 7, v.time_zone)));
  return private.resolve_surge(p_user, v_week, p_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- API
-- ---------------------------------------------------------------------------

-- get_kingdom now settles marches, places the week's camps, and returns the
-- army (camps, the latest march, units away) too.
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
  v_tax := private.settle_keep_tax(v_user, now());
  return private.economy_json(v_user, now())
    || jsonb_build_object('keepTaxPaid', v_tax, 'timeZoneAccepted', v_tz_ok,
      'kingdom', private.kingdom_json(v_user, now()),
      'surge', private.surge_json(v_user, now()),
      'army', private.army_json(v_user, now()));
end;
$$;

comment on function public.get_kingdom(text) is
  'get_economy plus the kingdom, the Mist surge, and the army (Mist camps, the latest march, units away).';

-- Building and recruiting bring home any army that's back first.
create or replace function public.build_building(p_building text, p_level int, p_request_id uuid)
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
  v_result := private.build(v_user, p_building, p_level, p_request_id, now());
  return v_result || jsonb_build_object('economy', private.economy_json(v_user, now()),
    'kingdom', private.kingdom_json(v_user, now()));
end;
$$;

create or replace function public.recruit_units(p_unit text, p_count int, p_request_id uuid)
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
  v_result := private.recruit(v_user, p_unit, p_count, p_request_id, now());
  return v_result || jsonb_build_object('economy', private.economy_json(v_user, now()),
    'kingdom', private.kingdom_json(v_user, now()));
end;
$$;

-- The army for the map: settles marches and places the week's camps first.
-- Errors: 42501 when not signed in.
create function public.get_army()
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
  return private.army_json(v_user, now())
    || jsonb_build_object('garrison', private.kingdom_json(v_user, now()) -> 'garrison');
end;
$$;

comment on function public.get_army() is
  'The caller''s Mist camps, latest march, units away and garrison, after settling marches and placing the week''s camps.';

-- Sends units against one of the caller's camps. p_units is {unit: count};
-- p_request_id is a UUID the app makes once per tap and reuses on retries.
-- Returns the result of private.send_army plus the army, economy and kingdom.
-- Errors: 42501 when not signed in, 22023 for bad units or a missing request id.
create function public.send_army(p_camp bigint, p_units jsonb, p_request_id uuid)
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
  v_result := private.send_army(v_user, p_camp, p_units, p_request_id, now());
  return v_result || jsonb_build_object(
    'army', private.army_json(v_user, now())
      || jsonb_build_object('garrison', private.kingdom_json(v_user, now()) -> 'garrison'),
    'economy', private.economy_json(v_user, now()),
    'kingdom', private.kingdom_json(v_user, now()));
end;
$$;

comment on function public.send_army(bigint, jsonb, uuid) is
  'Sends units from the garrison against a Mist camp, once per request id. Returns {ok, ...} with the army, economy and kingdom after it.';

-- Function privileges.
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.get_army() from public, anon;
revoke all on function public.send_army(bigint, jsonb, uuid) from public, anon;
grant execute on function public.get_army() to authenticated;
grant execute on function public.send_army(bigint, jsonb, uuid) to authenticated;
