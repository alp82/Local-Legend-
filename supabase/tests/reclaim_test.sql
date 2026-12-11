-- pgTAP tests for reclaiming land with the army: which cells can be
-- reclaimed (lost land and fenced-in pockets within 150 m, never open Mist),
-- sending (and every way it can't be sent), the land coming back on arrival,
-- losses, the army coming home, the public API, and privileges.
-- Run with: npx supabase test db
begin;

select plan(26);

insert into auth.users (id, aud, role, is_anonymous)
select ('e2000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 2) as i;

-- e01: a 21 × 21-cell square of land around home with a 3 × 3 hole in it (a
-- fenced-in pocket), and two cells just outside it that a surge took. e02: the
-- public API.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('e2000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

create function pg_temp.r(n int)
returns uuid
language sql
immutable
as $$
  select ('f2000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- The zoom 21 cell at a point n meters north and e meters east of a spot in Kraków.
create function pg_temp.base(n float8, e float8)
returns bigint
language sql
immutable
as $$
  select private.tile_of(extensions.st_transform(extensions.st_setsrid(extensions.st_makepoint(
    19.935 + e / (111320.0 * cos(radians(50.057))), 50.057 + n / 111320.0), 4326), 3857), 21)
$$;

-- The cell dx columns east and dy rows south of base.
create function pg_temp.cell(base bigint, dx int, dy int)
returns bigint
language sql
immutable
as $$
  select base + dx::bigint * 2097152 + dy
$$;

-- The center of a cell, as [lat, lng].
create function pg_temp.center(c bigint)
returns float8[]
language sql
immutable
as $$
  select array[extensions.st_y(p), extensions.st_x(p)]
  from (select extensions.st_transform(extensions.st_centroid(private.cell_envelope(c)), 4326) as p) x
$$;

create function pg_temp.preview(who uuid, c bigint)
returns jsonb
language sql
as $$
  select private.reclaim_preview(who, (pg_temp.center(c))[1], (pg_temp.center(c))[2])
$$;

create function pg_temp.send(who uuid, c bigint, units jsonb, req int, at timestamptz)
returns jsonb
language sql
as $$
  select private.send_reclaim(who, (pg_temp.center(c))[1], (pg_temp.center(c))[2], units, pg_temp.r(req), at)
$$;

create function pg_temp.troops(who uuid, unit text, n int)
returns void
language sql
as $$
  insert into public.player_garrison (user_id, unit, count) values (who, unit, n)
  on conflict (user_id, unit) do update set count = excluded.count;
$$;

create function pg_temp.count(who uuid, p_unit text)
returns int
language sql
as $$
  select coalesce((select g.count from public.player_garrison g where g.user_id = who and g.unit = p_unit), 0)
$$;

create function pg_temp.owns(who uuid, c bigint)
returns boolean
language sql
as $$
  select exists (select 1 from public.claimed_cells where user_id = who and cell = c)
$$;

create function pg_temp.outcome(result jsonb)
returns text
language sql
immutable
as $$
  select case when (result ->> 'ok')::boolean then 'ok' else result ->> 'reason' end
$$;

create function pg_temp.act_as(who uuid)
returns void
language sql
as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true)
$$;

create function pg_temp.t(seconds int default 0)
returns timestamptz
language sql
immutable
as $$
  select '2026-12-09 12:00 UTC'::timestamptz + make_interval(secs => seconds)
$$;

-- ---------------------------------------------------------------------------
-- The realm (e01)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(1));
-- Home first, then the square around it, except the hole at columns and rows 4 to 6.
insert into public.claimed_cells (user_id, cell, first_claimed_at)
values (pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 0, 0), '2026-11-20');
insert into public.claimed_cells (user_id, cell, first_claimed_at)
select pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), x, y), '2026-11-21'
from generate_series(-10, 10) x, generate_series(-10, 10) y
where not (x between 4 and 6 and y between 4 and 6)
on conflict do nothing;
select private.fix_homes(pg_temp.u(1));
-- A surge took two cells just east of the square.
insert into public.surge_lost_cells (user_id, week, cell, first_claimed_at)
values (pg_temp.u(1), '2026-11-30', pg_temp.cell(pg_temp.base(0, 0), 12, 0), '2026-11-21'),
       (pg_temp.u(1), '2026-11-30', pg_temp.cell(pg_temp.base(0, 0), 13, 0), '2026-11-21');

-- ---------------------------------------------------------------------------
-- Which cells
-- ---------------------------------------------------------------------------

select is((pg_temp.preview(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5)) ->> 'pocket')::int, 9,
  'The 3 × 3 hole is a fenced-in pocket');
select is((pg_temp.preview(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5)) ->> 'lost')::int, 2,
  'The two cells the surge took are within 150 m');
select is((pg_temp.preview(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5)) ->> 'required')::numeric, 33::numeric,
  'Reclaiming 11 cells takes 33 Attack');
select ok(not (pg_temp.preview(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5)) -> 'cells')
    @> to_jsonb(pg_temp.cell(pg_temp.base(0, 0), 11, 0)),
  'Open Mist next to the land can''t be reclaimed: it has to be walked');
select is((pg_temp.preview(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5)) -> 'cells')
    @> jsonb_build_array(pg_temp.cell(pg_temp.base(0, 0), 4, 4), pg_temp.cell(pg_temp.base(0, 0), 6, 6),
      pg_temp.cell(pg_temp.base(0, 0), 12, 0)), true,
  'The cells are the pocket''s and the lost ones');
select is((pg_temp.preview(pg_temp.u(1), pg_temp.base(0, 2000)) ->> 'required')::numeric, 0::numeric,
  'Nothing to reclaim far out in the Mist');
select ok((pg_temp.preview(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5)) ->> 'distanceM')::numeric between 70 and 110,
  'The distance from home is in meters');

-- A pocket too big for the search window is open Mist: a ring of land 40 cells across.
select private.ensure_economy(pg_temp.u(2));
insert into public.claimed_cells (user_id, cell, first_claimed_at)
select pg_temp.u(2), pg_temp.cell(pg_temp.base(0, 5000), x, y), '2026-11-21'
from generate_series(-20, 20) x, generate_series(-20, 20) y
where greatest(abs(x), abs(y)) = 20;
select is((pg_temp.preview(pg_temp.u(2), pg_temp.base(0, 5000)) ->> 'pocket')::int, 0,
  'A fenced-in area bigger than the search window has to be walked');
delete from public.claimed_cells where user_id = pg_temp.u(2);

-- ---------------------------------------------------------------------------
-- Sending (e01)
-- ---------------------------------------------------------------------------

select pg_temp.troops(pg_temp.u(1), 'pikeman', 20);
select is(pg_temp.outcome(pg_temp.send(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5), '{}', 1, pg_temp.t())),
  'no_units', 'An army needs units');
select is(pg_temp.send(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5), '{"pikeman": 10}', 2, pg_temp.t()) - 'ok',
  '{"reason": "too_weak", "required": 33, "attack": 20}'::jsonb, '10 Pikemen (20 Attack) are too weak for 11 cells');
select pg_temp.troops(pg_temp.u(1), 'pikeman-2', 10);
select is(pg_temp.send(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5), '{"pikeman-2": 10}', 2, pg_temp.t()) - 'ok',
  '{"reason": "too_weak", "required": 33, "attack": 30}'::jsonb, 'Tier II Pikemen bring their own Attack (30)');
delete from public.player_garrison where user_id = pg_temp.u(1) and unit = 'pikeman-2';
select is(pg_temp.outcome(pg_temp.send(pg_temp.u(1), pg_temp.base(0, 2000), '{"pikeman": 10}', 3, pg_temp.t())),
  'nothing_to_reclaim', 'Nothing to reclaim out in open Mist');
select throws_ok($$select private.send_reclaim(pg_temp.u(1), null, 19.9, '{"pikeman": 1}', pg_temp.r(4), pg_temp.t())$$,
  '22023', null, 'A position is required');

select is(pg_temp.outcome(pg_temp.send(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5), '{"pikeman": 20}', 5, pg_temp.t())),
  'ok', '20 Pikemen (40 Attack) march to reclaim it');
select is((select kind || ':' || array_length(cells, 1) from public.marches where request_id = pg_temp.r(5)), 'reclaim:11',
  'The march is a reclaim of 11 cells');
select is(pg_temp.count(pg_temp.u(1), 'pikeman'), 0, 'They leave the garrison');
select is(pg_temp.outcome(pg_temp.send(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5), '{"pikeman": 1}', 6, pg_temp.t(5))),
  'army_away', 'One march at a time');
select ok(not pg_temp.owns(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5)), 'Nothing is reclaimed before the army arrives');

-- ---------------------------------------------------------------------------
-- Arrival and home (e01)
-- ---------------------------------------------------------------------------

select private.settle_marches(pg_temp.u(1), pg_temp.t(120));
select is((select result ->> 'cells' from public.marches where request_id = pg_temp.r(5)), '11', 'The army reclaims 11 cells');
select ok(pg_temp.owns(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5)) and pg_temp.owns(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 13, 0)),
  'The pocket and the lost land are the player''s again');
select is((select result -> 'lost' from public.marches where request_id = pg_temp.r(5)), '{"pikeman": 1}'::jsonb,
  'The Mist fights back: 5% of the Pikemen fall');
select is((select count(*)::int from public.economy_ledger where user_id = pg_temp.u(1) and reason <> 'start'), 0,
  'Reclaiming pays no walking rewards');
select private.settle_marches(pg_temp.u(1), pg_temp.t(240));
select is(pg_temp.count(pg_temp.u(1), 'pikeman'), 19, 'The survivors come home');
select is((pg_temp.preview(pg_temp.u(1), pg_temp.cell(pg_temp.base(0, 0), 5, 5)) ->> 'required')::numeric, 0::numeric,
  'Nothing is left to reclaim there');

-- ---------------------------------------------------------------------------
-- The public API and privileges (e02)
-- ---------------------------------------------------------------------------

select pg_temp.act_as(pg_temp.u(2));
select is(public.preview_reclaim(50.057, 19.935 + 5000 / (111320.0 * cos(radians(50.057)))) ->> 'required', '0',
  'preview_reclaim answers the caller');
select set_config('role', 'anon', true);
select throws_ok($$select public.preview_reclaim(50.057, 19.935)$$, '42501', null, 'Signed-out callers can''t preview');
select set_config('role', 'postgres', true);

select * from finish();
rollback;
