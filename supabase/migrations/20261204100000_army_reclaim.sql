-- Reclaiming land with the army (docs/camps.md#reclaiming-land).
--
-- Land the player never walked stays walking-only: that's the game's promise.
-- The army may reclaim only two kinds of fog, within 150 m of a spot the player
-- picks:
--   Lost land: cells a surge took (public.surge_lost_cells) that aren't
--     claimed again yet. The player walked them once.
--   Fenced-in pockets: unclaimed cells completely enclosed by the player's own
--     land, like a courtyard, a private garden, a rail yard or a pond, which
--     nobody can or should walk. A pocket counts only if it fits inside the
--     search window (150 m + 60 m around the spot); a bigger one is open Mist.
-- The army marches there like a raid, needs 3 Attack for every cell, and
-- reclaims the cells on arrival; the Mist fights back, so 5% of each unit
-- sent falls (Archers never). Reclaiming pays no walking rewards: only the
-- land comes back. It's a march like any other: one army out at a time, and
-- units out don't defend in a surge.

set lock_timeout = '3s';

create function private.reclaim_settings(
  out radius_m numeric,        -- Cells whose center lies this close to the spot can be reclaimed.
  out window_margin_m numeric, -- A pocket must fit inside radius_m + this around the spot.
  out attack_per_cell numeric, -- Attack needed for each cell.
  out loss_share numeric       -- Share of each unit sent that falls.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 150, 60, 3, 0.05
$$;

comment on function private.reclaim_settings() is 'Reclaiming land with the army: placeholders until the economy sheet has them (docs/camps.md).';

-- Marches now go against a camp or to reclaim land.
alter table public.marches alter column camp_id drop not null;
alter table public.marches add column kind text not null default 'camp' check (kind in ('camp', 'reclaim'));
alter table public.marches add column target extensions.geometry(point, 4326) null;
alter table public.marches add column cells bigint[] null;
alter table public.marches add constraint marches_target_check
  check ((kind = 'camp') = (camp_id is not null) and (kind = 'reclaim') = (target is not null and cells is not null));

comment on column public.marches.kind is 'camp: a raid on camp_id. reclaim: reclaiming cells (lost land and fenced-in pockets) around target.';

-- ---------------------------------------------------------------------------
-- Which cells
-- ---------------------------------------------------------------------------

-- The cells the player can reclaim around p_point (EPSG:3857): lost land and
-- fenced-in pockets within radius_m. Pockets are found by a flood fill over
-- the unclaimed cells of a square window around the point, starting from its
-- edge: an unclaimed cell the fill can't reach is fenced in by claimed land.
create function private.reclaim_cells(p_user uuid, p_point extensions.geometry)
returns table (cell bigint, kind text)
language plpgsql
stable
set search_path = ''
as $$
declare
  s record;
  v_zoom int := (select r.cell_zoom from private.claim_rules() r);
  v_n bigint;
  v_size float8;
  v_h float8 := 20037508.342789244;
  v_k float8;
  v_r float8;
  v_w int;
  v_cx bigint;
  v_cy bigint;
begin
  select * into s from private.reclaim_settings();
  v_n := (2 ^ v_zoom)::bigint;
  v_size := 2 * v_h / v_n;
  v_k := private.mercator_scale(extensions.st_y(p_point));
  v_r := s.radius_m * v_k;
  v_w := ceil((s.radius_m + s.window_margin_m) * v_k / v_size)::int;
  v_cx := floor((extensions.st_x(p_point) + v_h) / v_size)::bigint;
  v_cy := floor((v_h - extensions.st_y(p_point)) / v_size)::bigint;

  return query
  with recursive win as (
    select x, y, x * v_n + y as c,
      exists (select 1 from public.claimed_cells cc where cc.user_id = p_user and cc.cell = x * v_n + y) as claimed,
      abs(x - v_cx) = v_w or abs(y - v_cy) = v_w as edge
    from generate_series(v_cx - v_w, v_cx + v_w) x, generate_series(v_cy - v_w, v_cy + v_w) y
  ),
  open_cells (x, y) as (
    select w.x, w.y from win w where w.edge and not w.claimed
    union
    select w.x, w.y
    from open_cells o
    join win w on not w.claimed
      and ((w.x = o.x and abs(w.y - o.y) = 1) or (w.y = o.y and abs(w.x - o.x) = 1))
  ),
  near as (
    select w.* from win w
    where not w.claimed
      and extensions.st_dwithin(
        extensions.st_point(-v_h + (w.x + 0.5) * v_size, v_h - (w.y + 0.5) * v_size, 3857), p_point, v_r)
  )
  select n.c,
    case when exists (select 1 from public.surge_lost_cells l where l.user_id = p_user and l.cell = n.c) then 'lost' else 'pocket' end
  from near n
  where exists (select 1 from public.surge_lost_cells l where l.user_id = p_user and l.cell = n.c)
     or not exists (select 1 from open_cells o where o.x = n.x and o.y = n.y)
  order by n.c;
end;
$$;

comment on function private.reclaim_cells(uuid, extensions.geometry) is
  'Lost land and fenced-in pockets within the reclaim radius of a point: the cells an army may reclaim.';

-- What reclaiming around (p_lat, p_lng) would take: {cells, lost, pocket,
-- required (Attack), distanceM (from home), radiusM, lat, lng}.
create function private.reclaim_preview(p_user uuid, p_lat float8, p_lng float8)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with p as (
    select extensions.st_transform(extensions.st_setsrid(extensions.st_point(p_lng, p_lat), 4326), 3857) as g
  ),
  c as (
    select r.cell, r.kind from p, private.reclaim_cells(p_user, p.g) r
  ),
  s as (
    select * from private.reclaim_settings()
  )
  select jsonb_build_object(
    'lat', p_lat, 'lng', p_lng,
    'cells', coalesce((select jsonb_agg(c.cell order by c.cell) from c), '[]'::jsonb),
    'lost', (select count(*) from c where c.kind = 'lost'),
    'pocket', (select count(*) from c where c.kind = 'pocket'),
    'required', (select count(*) from c) * s.attack_per_cell,
    'distanceM', (select round((extensions.st_distance(p.g, h.g) / private.mercator_scale(extensions.st_y(p.g)))::numeric)
                  from (select private.home_point(p_user) as g) h where h.g is not null),
    'radiusM', s.radius_m)
  from p, s
$$;

-- ---------------------------------------------------------------------------
-- Sending
-- ---------------------------------------------------------------------------

-- Sends p_units to reclaim the land around (p_lat, p_lng) for p_request_id at
-- p_at. Returns {ok: true, march} or {ok: false, reason}: no_home,
-- nothing_to_reclaim, army_away, no_units, not_enough_units (with available),
-- or too_weak (with required and attack). A repeated request id returns the
-- march with duplicate: true.
create function private.send_reclaim(p_user uuid, p_lat float8, p_lng float8, p_units jsonb, p_request_id uuid, p_at timestamptz)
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
  v_travel := make_interval(secs => round(coalesce((v_preview ->> 'distanceM')::numeric, 0) / (v_speed * 1000 / 3600.0))::float8);
  insert into public.marches (user_id, request_id, kind, camp_id, target, cells, units, attack, departed_at, arrive_at, return_at)
  values (p_user, p_request_id, 'reclaim', null, v_point, v_cells,
    (select jsonb_object_agg(key, (value #>> '{}')::int) from jsonb_each(p_units) where (value #>> '{}')::int > 0),
    v_attack, p_at, p_at + v_travel, p_at + 2 * v_travel)
  returning * into v_march;

  return jsonb_build_object('ok', true, 'duplicate', false, 'march', private.march_json(v_march));
end;
$$;

-- ---------------------------------------------------------------------------
-- The fight, now for reclaiming too
-- ---------------------------------------------------------------------------

-- As in *_mist_camps.sql for raids. A reclaim reclaims, on arrival, the cells
-- it set out for that are still unclaimed (the player may have walked some
-- meanwhile), when the Attack is at least attack_per_cell for each; 5% of
-- each unit falls either way (never the never_lost units).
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
        s.lead_radius_m * v_k));
  v_attack := round(m.attack * (1 + case when v_led then s.lead_bonus else 0 end), 2);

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

-- ---------------------------------------------------------------------------
-- As the app shows it
-- ---------------------------------------------------------------------------

create or replace function private.march_json(m public.marches)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id, 'kind', m.kind, 'campId', m.camp_id,
    'target', case when m.target is not null
      then jsonb_build_object('lat', extensions.st_y(m.target), 'lng', extensions.st_x(m.target)) end,
    'cells', coalesce(array_length(m.cells, 1), 0),
    'units', m.units, 'attack', m.attack,
    'departedAt', m.departed_at, 'arriveAt', m.arrive_at, 'returnAt', m.return_at,
    'status', case when m.returned_at is not null then 'home' when m.fought_at is not null then 'returning' else 'marching' end,
    'result', m.result)
$$;

-- army_json gains the reclaim settings in rules.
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
      'leadRadiusM', s.lead_radius_m, 'leadBonus', s.lead_bonus,
      'reclaimRadiusM', rs.radius_m, 'reclaimAttackPerCell', rs.attack_per_cell, 'reclaimLoss', rs.loss_share))
  from s, rs
$$;

-- ---------------------------------------------------------------------------
-- API
-- ---------------------------------------------------------------------------

-- What reclaiming the land around a spot would take, for the map. Errors:
-- 42501 when not signed in, 22023 without a position.
create function public.preview_reclaim(p_lat float8, p_lng float8)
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
  if p_lat is null or p_lng is null or abs(p_lat) > 85 or abs(p_lng) > 180 then
    raise exception 'a position is required' using errcode = '22023';
  end if;
  return private.reclaim_preview(v_user, p_lat, p_lng);
end;
$$;

comment on function public.preview_reclaim(float8, float8) is
  'The lost land and fenced-in pockets the caller''s army could reclaim around a spot, and the Attack it needs.';

-- Sends units to reclaim the land around a spot. p_units is {unit: count};
-- p_request_id is a UUID the app makes once per tap and reuses on retries.
-- Returns the result of private.send_reclaim plus the army, economy and
-- kingdom. Errors: 42501 when not signed in, 22023 for bad input.
create function public.send_reclaim(p_lat float8, p_lng float8, p_units jsonb, p_request_id uuid)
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
  v_result := private.send_reclaim(v_user, p_lat, p_lng, p_units, p_request_id, now());
  return v_result || jsonb_build_object(
    'army', private.army_json(v_user, now())
      || jsonb_build_object('garrison', private.kingdom_json(v_user, now()) -> 'garrison'),
    'economy', private.economy_json(v_user, now()),
    'kingdom', private.kingdom_json(v_user, now()));
end;
$$;

comment on function public.send_reclaim(float8, float8, jsonb, uuid) is
  'Sends units from the garrison to reclaim lost land and fenced-in pockets around a spot, once per request id.';

-- Function privileges.
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.preview_reclaim(float8, float8) from public, anon;
revoke all on function public.send_reclaim(float8, float8, jsonb, uuid) from public, anon;
grant execute on function public.preview_reclaim(float8, float8) to authenticated;
grant execute on function public.send_reclaim(float8, float8, jsonb, uuid) to authenticated;
