-- Territory: GPS jumps between tall buildings no longer cost a walk its land.
--
-- What went wrong. Between tall buildings a reflected signal can move a phone's
-- position 40 to 80 m in a few seconds, and back a little later. That reads as
-- faster than 3.5 m/s even after *_gps_accuracy.sql subtracts up to 10 m of
-- accuracy at each end, so it counted as a vehicle, and the 120 s vehicle buffer
-- dropped 2 minutes of walking on each side of it. A few jumps lost a whole
-- walk. The phone draws the same rule ahead of the server
-- (mobile/src/lib/freshLand.ts), so the ground opened, then closed again as soon
-- as the next jump came.
--
-- The rule. A segment that is too fast over 10 s is now a 'jump' instead of
-- 'fast' when all of this holds:
--   1. Nothing kept that speed up: no stretch of sustain_s (60 s) that ends
--      between it and sustain_s later is faster than max_foot_speed_mps, and at
--      least one such stretch exists. A bus or car between two stops does.
--   2. What the phone measured explains the hop: its own speed (from the
--      satellites' Doppler shift, which reflections barely touch) stayed at a
--      walk the whole time, or the hop is within jump_accuracy_factor (1.5)
--      times the accuracy it reported at both ends. A car that stops at every
--      light passes 1, but not this.
-- A jump claims and pays nothing itself, adds no distance on foot, and has no
-- vehicle buffer.
--
-- freshLand.ts has the same rule. Change both together.

set lock_timeout = '3s';

create function private.jump_rules(
  out sustain_s float8,             -- A vehicle keeps its speed up over this long.
  out jump_accuracy_factor float8   -- A jump may be off by this many times the reported accuracy.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 60.0, 1.5
$$;

comment on function private.jump_rules() is
  'What tells a GPS jump from a vehicle, in one place. Mirrored in mobile/src/lib/freshLand.ts.';

-- Same contract as *_gps_accuracy.sql, with the kind 'jump'.
create or replace function private.classified_points(p_user uuid, p_session text, p_from timestamptz, p_to timestamptz)
returns table (
  session_id text, recorded_at timestamptz, geom extensions.geometry,
  prev_t timestamptz, prev_geom extensions.geometry, dist_m float8, kind text
)
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  r record;
  j record;
  v_span interval;
  v_long interval;
  v_margin interval;
begin
  select * into r from private.claim_rules();
  select * into j from private.jump_rules();
  v_span := make_interval(secs => r.speed_span_s);
  v_long := make_interval(secs => j.sustain_s);
  -- A long stretch starts at most sustain_s + max_gap_s before its end.
  v_margin := make_interval(secs => j.sustain_s + r.max_gap_s);

  return query
  with pts as (
    select w.session_id, w.recorded_at, w.geom, w.accuracy_m::float8 as acc, w.speed_mps::float8 as spd,
      lag(w.recorded_at) over s as prev_t,
      lag(w.geom) over s as prev_geom,
      lag(w.accuracy_m::float8) over s as prev_acc
    from public.walk_points w
    where w.user_id = p_user
      and (p_session is null or w.session_id = p_session)
      -- Later points too: whether a vehicle keeps going shows only after it.
      and w.recorded_at between p_from - v_margin and p_to + v_long
    window s as (partition by w.session_id order by w.recorded_at)
  ),
  segs as (
    select p.*,
      extract(epoch from p.recorded_at - p.prev_t)::float8 as dt_s,
      extensions.st_distance(p.prev_geom::extensions.geography, p.geom::extensions.geography, false) as d
    from pts p
  ),
  runs as (
    -- Stretches without a gap: a span never reaches across one.
    select g.*,
      count(*) filter (where g.dt_s > r.max_gap_s or g.d > r.max_gap_m)
        over (partition by g.session_id order by g.recorded_at) as run
    from segs g
  ),
  spans as (
    -- The latest points of the same stretch at least speed_span_s, and at least
    -- sustain_s, earlier, and the phone's own speeds over the short span.
    select u.*,
      last_value(u.recorded_at) over f as span_t,
      last_value(u.geom) over f as span_geom,
      last_value(u.acc) over f as span_acc,
      last_value(u.spd) over f as span_spd,
      last_value(u.recorded_at) over l as long_t,
      last_value(u.geom) over l as long_geom,
      last_value(u.acc) over l as long_acc,
      bool_and(coalesce(u.spd between 0 and r.max_foot_speed_mps, false)) over n as near_slow,
      max(u.spd) over n as near_spd
    from runs u
    window f as (partition by u.session_id, u.run order by u.recorded_at
                 range between unbounded preceding and v_span preceding),
           l as (partition by u.session_id, u.run order by u.recorded_at
                 range between unbounded preceding and v_long preceding),
           n as (partition by u.session_id, u.run order by u.recorded_at
                 range between v_span preceding and current row)
  ),
  measured as (
    select x.*,
      extract(epoch from x.recorded_at - coalesce(x.span_t, x.prev_t))::float8 as span_s,
      extensions.st_distance(coalesce(x.span_geom, x.prev_geom)::extensions.geography,
        x.geom::extensions.geography, false) as span_m,
      case when x.span_t is null then x.prev_acc else x.span_acc end as start_acc,
      -- Whether the last sustain_s kept up a vehicle's speed. Null: too soon to say.
      (extensions.st_distance(x.long_geom::extensions.geography, x.geom::extensions.geography, false)
        - least(greatest(coalesce(x.long_acc, 0), 0), r.max_accuracy_credit_m)
        - least(greatest(coalesce(x.acc, 0), 0), r.max_accuracy_credit_m))
        / extract(epoch from x.recorded_at - x.long_t)::float8 > r.max_foot_speed_mps as kept_up
    from spans x
  ),
  kinds as (
    select m.*,
      private.segment_kind(m.dt_s, m.d, m.span_s, m.span_m, m.start_acc, m.acc) as base_kind,
      bool_or(m.kept_up) over a as vehicle,
      -- A phone that can't measure speed says nothing, -1, or 0 every time.
      (m.near_slow and (m.span_t is null or coalesce(m.span_spd between 0 and r.max_foot_speed_mps, false))
        and greatest(m.near_spd, m.span_spd) > 0)
      or m.span_m - r.max_foot_speed_mps * m.span_s
           <= j.jump_accuracy_factor * (coalesce(m.start_acc, 0) + coalesce(m.acc, 0)) as explained
    from measured m
    window a as (partition by m.session_id, m.run order by m.recorded_at
                 range between current row and v_long following)
  )
  select k.session_id, k.recorded_at, k.geom, k.prev_t, k.prev_geom, k.d,
    -- vehicle is null when no long stretch around it is known yet.
    case when k.base_kind = 'fast' and k.vehicle is false and k.explained then 'jump' else k.base_kind end
  from kinds k
  where k.recorded_at between p_from and p_to;
end;
$$;

comment on function private.classified_points(uuid, text, timestamptz, timestamptz) is
  'A player''s stored points in [p_from, p_to] (one session, or all), each with the segment ending there and its kind (walk, fast, jump, gap, or null). The one place segments are classified.';

-- A too-fast segment near the start of a stretch may turn out to be a jump up to
-- sustain_s later, so each claim looks back that much further. Looking at a
-- range again is safe (see private.claim_walk).
create or replace function private.claim_settled(
  p_user uuid, p_session text, p_from timestamptz, p_to timestamptz, p_ref text,
  out new_cells int, out reward jsonb, out detours jsonb
)
language plpgsql
set search_path = ''
as $$
declare
  v_from timestamptz := p_from - (select make_interval(secs => j.sustain_s) from private.jump_rules() j);
  v_cells bigint[];
begin
  select c.new_cells, c.reward, c.detours into new_cells, reward, detours
  from private.claim_walk(p_user, p_session, v_from, p_to, p_ref) c;
  if new_cells > 0 then
    -- The cells the walk claimed in this range carry its times.
    v_cells := array(select cc.cell from public.claimed_cells cc
                     where cc.user_id = p_user and cc.first_claimed_at between v_from and p_to);
    perform private.fill_pockets(p_user, v_cells, p_to);
    -- Again, with the pockets (claimed at p_to).
    perform private.pay_mine_captures(p_user,
      array(select cc.cell from public.claimed_cells cc
            where cc.user_id = p_user and cc.first_claimed_at between v_from and p_to));
  end if;
end;
$$;

comment on function private.claim_settled(uuid, text, timestamptz, timestamptz, text) is
  'Claims the settled walking in [p_from, p_to] (private.claim_walk), then the small fenced-in pockets it closed, then pays for the mines captured.';

-- Gives back what jumps cost the last 7 days' walks: land, pay, chests and mines,
-- each still paid once. Only walking since the player's last surge, so land the
-- Mist took stays taken.
create function private.reclaim_jumped_walks(p_since timestamptz)
returns int
language plpgsql
set search_path = ''
as $$
declare
  s record;
  v_cells int;
  v_total int := 0;
begin
  for s in
    select ws.user_id, ws.session_id, ws.last_point_at,
      greatest(p_since, ws.first_point_at,
        (select max(sr.due_at) from public.surge_results sr
         where sr.user_id = ws.user_id and sr.outcome <> 'not_yet')) as since
    from public.walk_sessions ws
    where ws.last_point_at > p_since
    order by ws.user_id, ws.first_point_at
  loop
    continue when s.since >= s.last_point_at;
    continue when not exists (
      select 1 from private.classified_points(s.user_id, s.session_id, s.since, s.last_point_at) c where c.kind = 'jump');
    perform 1 from public.walk_sessions ws
    where ws.user_id = s.user_id and ws.session_id = s.session_id
    for update;
    -- claim_settled looks back sustain_s further; start that much later.
    select c.new_cells into v_cells
    from private.claim_settled(s.user_id, s.session_id,
      s.since + (select make_interval(secs => j.sustain_s) from private.jump_rules() j),
      s.last_point_at, 'jumps:' || s.session_id) c;
    update public.walk_sessions ws
    set new_cells = ws.new_cells + v_cells, updated_at = now()
    where ws.user_id = s.user_id and ws.session_id = s.session_id;
    v_total := v_total + v_cells;
  end loop;
  return v_total;
end;
$$;

comment on function private.reclaim_jumped_walks(timestamptz) is
  'Claims again the walks since the given time that hold GPS jumps, with today''s rules. Returns the cells given back. Safe to run twice.';

select private.reclaim_jumped_walks(now() - interval '7 days');

revoke all on all functions in schema private from public, anon, authenticated;
