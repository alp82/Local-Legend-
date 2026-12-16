-- Legend map: paint a new player's ground before their first walk.
--
-- The tile queue paints only near the caller's own ground: their claimed land and the positions
-- they uploaded in the last 7 days. A new player has neither, so outside pre-painted areas they
-- see the painted land drawn from the street map (no painting) until their first walk is
-- uploaded. The map reveal (docs/map-reveal.md) shows them their streets in the first minute,
-- so the painting should be there by then.
--
-- Now a player with no land tells the server where they are (set_legend_map_start), once their
-- position is known:
--
--   - It's kept in public.legend_map_starts and counts as their ground for the same
--     recent_positions as an uploaded position, so the tiles around it can be requested as usual,
--     within every existing limit (per-player cap, global daily limit, queue depth, rate limit).
--   - The call also requests the 3 × 3 z16 tiles around the position at once, on screen
--     (priority 0), so painting starts before the app's next request.
--   - Only while the player has no land (afterwards their land is their ground), and at most
--     legend_map_config.start_positions places per player (a move within the same z16 tile doesn't
--     count), so it can't be used to paint arbitrary places again and again.
--
-- request_legend_map_tiles is as in 20261126200000_legend_map_rename.sql, except the ground also
-- holds the start.

set lock_timeout = '3s';

alter table public.legend_map_config
  add column start_positions int not null default 3 check (start_positions >= 0);

comment on column public.legend_map_config.start_positions is
  'From how many places (z16 tiles) a player with no land may start (set_legend_map_start). 0 turns starts off.';

create table public.legend_map_starts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  geom extensions.geometry(point, 4326) not null,
  x16 int not null,
  y16 int not null,
  set_at timestamptz not null default now(),
  times int not null default 1
);

comment on table public.legend_map_starts is
  'Where a player with no land starts (set_legend_map_start): their ground for the Legend map until their first walk. times counts the moves to another z16 tile.';

alter table public.legend_map_starts enable row level security;
revoke all on table public.legend_map_starts from anon, authenticated;
-- No policies: players set it only through set_legend_map_start.

-- ---------------------------------------------------------------------------
-- The request, with the start as ground
-- ---------------------------------------------------------------------------

create or replace function public.request_legend_map_tiles(p_tiles jsonb, p_visible integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  c public.legend_map_config;
  v_day date := (now() at time zone 'utc')::date;
  v_req jsonb;
  v_visible int;
  v_last timestamptz;
  v_used int;
  v_global int;
  v_depth int;
  v_room int;
  v_reason text;
  v_queued int := 0;
  v_cost int := 0;
  v_far int := 0;
  v_wanted int := 0;
  v_pending jsonb;
  v_target int;                                  -- the version being painted: the staged one during a release
  v_ready jsonb;
  ts16 constant float8 := 40075016.686 / 65536;   -- a z16 tile's width at the equator, metres
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into c from public.legend_map_config;
  if p_tiles is null or jsonb_typeof(p_tiles) <> 'array' then
    raise exception 'p_tiles must be an array of [z, x, y]' using errcode = '22023';
  end if;
  if jsonb_array_length(p_tiles) > c.max_tiles_per_call then
    raise exception 'at most % tiles per call', c.max_tiles_per_call using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_tiles) e(t)
    where jsonb_typeof(e.t) <> 'array' or jsonb_array_length(e.t) <> 3
      or jsonb_typeof(e.t -> 0) <> 'number' or jsonb_typeof(e.t -> 1) <> 'number' or jsonb_typeof(e.t -> 2) <> 'number'
      or (e.t ->> 0) !~ '^\d+$' or (e.t ->> 1) !~ '^\d+$' or (e.t ->> 2) !~ '^\d+$'
      or (e.t ->> 0)::int not in (15, 16)
      or (e.t ->> 1)::bigint >= (1::bigint << (e.t ->> 0)::int)
      or (e.t ->> 2)::bigint >= (1::bigint << (e.t ->> 0)::int)
  ) then
    raise exception 'each tile must be [z, x, y] with z 15 or 16 and x, y on the grid' using errcode = '22023';
  end if;

  if not c.enabled then
    return jsonb_build_object('enabled', false, 'version', c.version, 'pending', '[]'::jsonb, 'ready', '[]'::jsonb,
      'queued', 0, 'capped', false, 'reason', null, 'far', 0);
  end if;

  v_visible := least(greatest(coalesce(p_visible, 0), 0), c.max_visible_tiles);
  -- During a release the worker paints the staged version (its painter); new tiles go there, so they're
  -- ready when phones switch. The live version gets no new tiles in the meantime.
  v_target := coalesce(c.staging_version, c.version);

  -- The request as rows: n is its first position (screen tiles first), repeats folded.
  select coalesce(jsonb_agg(jsonb_build_object('n', r.n, 'z', r.z, 'x', r.x, 'y', r.y)), '[]'::jsonb) into v_req
  from (
    select min(e.n)::int as n, (e.t ->> 0)::int as z, (e.t ->> 1)::int as x, (e.t ->> 2)::int as y
    from jsonb_array_elements(p_tiles) with ordinality e(t, n)
    group by 2, 3, 4
  ) r;

  -- The player's row for today, locked: parallel calls of one player wait for each other,
  -- so the cap is checked against what the others queued.
  insert into public.legend_map_requests (player, day) values (v_uid, v_day) on conflict do nothing;
  select r.tiles, r.last_request_at into v_used, v_last
  from public.legend_map_requests r where r.player = v_uid and r.day = v_day for update;

  if v_last is not null and v_last > now() - c.min_request_interval then
    v_reason := 'throttled';
  else
    update public.legend_map_requests r set last_request_at = now() where r.player = v_uid and r.day = v_day;

    -- Today's global row, locked the same way (always after the player's row: no deadlock).
    insert into public.legend_map_daily (day) values (v_day) on conflict do nothing;
    select d.tiles into v_global from public.legend_map_daily d where d.day = v_day for update;

    -- Players' tiles waiting or painting (pre-painting has its own pace and doesn't count).
    select coalesce(sum(t.cost), 0)::int into v_depth
    from public.legend_map_tiles t
    where t.version = v_target and t.priority < 2
      and (t.status in ('queued', 'painting') or (t.status = 'failed' and t.attempts < c.max_attempts));

    -- The caller's own ground, as z16 tiles: claimed cells (a cell id is x * 2^21 + y at
    -- zoom 21), the positions they submitted recently, and where they start (new).
    -- Materialized: read once, not once per requested tile (a big territory would otherwise
    -- hold the global lock for seconds).
    with ground as materialized (
      select distinct (cc.cell / 2097152)::int >> 5 as gx, (cc.cell % 2097152)::int >> 5 as gy
      from public.claimed_cells cc where cc.user_id = v_uid
      union
      select distinct p.x, p.y
      from public.walk_points w, private.legend_map_z16(extensions.st_x(w.geom), extensions.st_y(w.geom)) p
      where w.user_id = v_uid and w.recorded_at > now() - c.recent_positions
      union
      -- New: where a player with no land yet said they start (set_legend_map_start), while recent.
      select s.x16, s.y16
      from public.legend_map_starts s
      where s.user_id = v_uid and s.set_at > now() - c.recent_positions
    ),
    req as (
      select q.n, q.z::smallint as z, q.x, q.y,
        -- a z15 tile is made from its four z16 children: charge the ones not painted or queued
        case when q.z = 15 then 1 + (
          select 4 - count(*) from public.legend_map_tiles k
          where k.version = v_target and k.z = 16 and k.x in (q.x * 2, q.x * 2 + 1) and k.y in (q.y * 2, q.y * 2 + 1)
        ) else 1 end::int as cost,
        -- the tile in z16 coordinates (its corner, and its middle)
        case when q.z = 15 then q.x * 2 else q.x end as x16,
        case when q.z = 15 then q.y * 2 else q.y end as y16,
        case when q.z = 15 then q.x * 2 + 1.0 else q.x + 0.5 end as mx16,
        case when q.z = 15 then q.y * 2 + 1.0 else q.y + 0.5 end as my16
      from jsonb_to_recordset(v_req) q(n int, z int, x int, y int)
    ),
    -- the middle of the screen: of the tiles on screen, or of all if none is
    mid as (
      select avg(r.mx16) as mx, avg(r.my16) as my from req r where r.n <= v_visible or v_visible = 0
    ),
    fresh as (
      select r.*,
        exists (
          select 1 from ground g
          where abs(g.gx - r.x16) <= reach.n + (r.z = 15)::int and abs(g.gy - r.y16) <= reach.n + (r.z = 15)::int
        ) as near
      from req r
      cross join lateral (
        select ceil(c.near_player_m / (ts16 * cos(atan(sinh(pi() * (1 - 2 * (r.y16 + 0.5) / 65536.0))))))::int as n
      ) reach
      where not exists (
        select 1 from public.legend_map_tiles t
        where t.version = v_target and t.z = r.z and t.x = r.x and t.y = r.y
      )
    ),
    -- on screen first, then nearest the middle of the screen
    near_fresh as (
      select f.*, sum(f.cost) over (
        order by f.n > v_visible, (f.mx16 - m.mx) ^ 2 + (f.my16 - m.my) ^ 2, f.n
        rows unbounded preceding) as cum
      from fresh f, mid m where f.near
    ),
    limits as (
      select greatest(0, least(c.daily_tiles_per_player - v_used, c.global_daily_tiles - v_global, c.max_queue_depth - v_depth)) as room
    ),
    ins as (
      insert into public.legend_map_tiles (version, z, x, y, priority, requested_by, cost, last_requested_at)
      select v_target, nf.z, nf.x, nf.y, case when nf.n <= v_visible then 0 else 1 end, v_uid, nf.cost, now()
      from near_fresh nf, limits l
      where nf.cum <= l.room
      on conflict do nothing
      returning cost
    )
    select
      (select count(*) from ins)::int,
      coalesce((select sum(cost) from ins), 0)::int,
      (select count(*) from fresh where not near)::int,
      coalesce((select sum(cost) from fresh where near), 0)::int
    into v_queued, v_cost, v_far, v_wanted;

    if v_cost < v_wanted then
      v_room := least(c.daily_tiles_per_player - v_used, c.global_daily_tiles - v_global, c.max_queue_depth - v_depth);
      v_reason := case
        when c.daily_tiles_per_player - v_used = v_room then 'player'
        when c.global_daily_tiles - v_global = v_room then 'global'
        else 'queue' end;
    end if;

    if v_cost > 0 then
      update public.legend_map_requests r set tiles = r.tiles + v_cost where r.player = v_uid and r.day = v_day;
      update public.legend_map_daily d set tiles = d.tiles + v_cost where d.day = v_day;
    end if;
  end if;

  -- What phones still look at: a release re-paints tiles requested within release_recent (at most one write per
  -- tile and day).
  update public.legend_map_tiles t set last_requested_at = now()
  from jsonb_to_recordset(v_req) q(n int, z int, x int, y int)
  where t.version = c.version and t.z = q.z and t.x = q.x and t.y = q.y
    and (t.last_requested_at is null or t.last_requested_at < now() - interval '1 day');

  select
    coalesce(jsonb_agg(jsonb_build_array(t.z, t.x, t.y) order by q.n) filter (
      where t.status in ('queued', 'painting') or (t.status = 'failed' and t.attempts < c.max_attempts)), '[]'::jsonb),
    coalesce(jsonb_agg(jsonb_build_array(t.z, t.x, t.y) order by q.n) filter (where t.status = 'ready'), '[]'::jsonb)
  into v_pending, v_ready
  from jsonb_to_recordset(v_req) q(n int, z int, x int, y int)
  join public.legend_map_tiles t on t.version = c.version and t.z = q.z and t.x = q.x and t.y = q.y;

  return jsonb_build_object('enabled', true, 'version', c.version, 'pending', v_pending, 'ready', v_ready,
    'queued', v_queued, 'capped', v_reason is not null, 'reason', v_reason, 'far', v_far);
end;
$function$;

comment on function public.request_legend_map_tiles(p_tiles jsonb, p_visible integer) is
  'Queues the requested Legend map tiles never painted that lie near the caller''s own ground (claimed land, recent positions, or where they start), within the limits in legend_map_config; returns {enabled, version, pending, ready, queued, capped, reason, far}.';

-- ---------------------------------------------------------------------------
-- Setting the start
-- ---------------------------------------------------------------------------

-- Keeps where a player with no land starts, and requests the 3 × 3 z16 tiles around it on screen.
-- Returns request_legend_map_tiles's answer for those tiles with ok true, or {ok: false, reason}:
--   off   the Legend map is switched off
--   land  the player has land: their land is their ground
--   used  they've started from start_positions places already
create function public.set_legend_map_start(p_lng float8, p_lat float8)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  c public.legend_map_config;
  v_x int;
  v_y int;
  s public.legend_map_starts;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_lng is null or p_lat is null or p_lng < -180 or p_lng > 180 or p_lat < -85 or p_lat > 85 then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  select * into c from public.legend_map_config;
  if not c.enabled then
    return jsonb_build_object('ok', false, 'reason', 'off');
  end if;
  if exists (select 1 from public.claimed_cells cc where cc.user_id = v_uid) then
    return jsonb_build_object('ok', false, 'reason', 'land');
  end if;

  select p.x, p.y into v_x, v_y from private.legend_map_z16(p_lng, p_lat) p;
  -- one call per player at a time (two first calls would both insert)
  perform pg_advisory_xact_lock(hashtextextended('legend_map_start:' || v_uid::text, 0));
  select * into s from public.legend_map_starts t where t.user_id = v_uid;
  if s.user_id is null then
    if c.start_positions < 1 then
      return jsonb_build_object('ok', false, 'reason', 'used');
    end if;
    insert into public.legend_map_starts (user_id, geom, x16, y16)
    values (v_uid, extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326), v_x, v_y);
  elsif s.x16 = v_x and s.y16 = v_y then
    -- the same place: still recent
    update public.legend_map_starts t set set_at = now() where t.user_id = v_uid;
  elsif s.times >= c.start_positions then
    return jsonb_build_object('ok', false, 'reason', 'used');
  else
    update public.legend_map_starts t
    set geom = extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326), x16 = v_x, y16 = v_y,
      set_at = now(), times = t.times + 1
    where t.user_id = v_uid;
  end if;

  return jsonb_build_object('ok', true) || public.request_legend_map_tiles(
    (select jsonb_agg(jsonb_build_array(16, v_x + dx, v_y + dy) order by abs(dx) + abs(dy), dy, dx)
     from generate_series(-1, 1) dx, generate_series(-1, 1) dy
     where v_x + dx between 0 and 65535 and v_y + dy between 0 and 65535),
    9);
end;
$$;

comment on function public.set_legend_map_start(float8, float8) is
  'For a player with no land: keeps where they start as their Legend map ground (recent_positions long, at most start_positions moves) and requests the 3 × 3 z16 tiles around it. Returns {ok, reason} or {ok: true} with request_legend_map_tiles''s answer.';

revoke all on function public.set_legend_map_start(float8, float8) from public, anon;
grant execute on function public.set_legend_map_start(float8, float8) to authenticated;
