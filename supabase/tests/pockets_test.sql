-- pgTAP tests for small fenced-in pockets filling themselves (a courtyard, a
-- strip between two streets), the ones that don't (too big, open to the Mist,
-- holding land a surge took), the walk's claim calling it, and get_news
-- (captured mines and opened chests).
-- Run with: npx supabase test db
begin;

select plan(15);

insert into auth.users (id, aud, role, is_anonymous)
select ('e7000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 2) as i;

-- e01: pockets, 1 km apart from each other, in Kraków (a cell is about
-- 12.3 m wide there, so 2 ha is 133 cells). e02: news.

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('e7000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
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

-- Claims a w × h ring of cells (the border only) with its corner at base, and
-- returns the ring's cells.
create function pg_temp.ring(who uuid, base bigint, w int, h int)
returns bigint[]
language sql
as $$
  with c as (
    select pg_temp.cell(base, x, y) as cell
    from generate_series(0, w - 1) x, generate_series(0, h - 1) y
    where x in (0, w - 1) or y in (0, h - 1)
  ),
  ins as (
    insert into public.claimed_cells (user_id, cell, first_claimed_at)
    select who, cell, '2026-12-01' from c
    on conflict do nothing
  )
  select array_agg(cell) from c
$$;

create function pg_temp.claimed(who uuid, base bigint, dx int, dy int)
returns boolean
language sql
as $$
  select exists (select 1 from public.claimed_cells where user_id = who and cell = pg_temp.cell(base, dx, dy))
$$;

create function pg_temp.act_as(who uuid)
returns void
language sql
as $$
  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- ---------------------------------------------------------------------------
-- Pockets (e01)
-- ---------------------------------------------------------------------------

-- A courtyard: a 7 × 7 ring around a 5 × 5 hole (25 cells).
select is(private.fill_pockets(pg_temp.u(1), pg_temp.ring(pg_temp.u(1), pg_temp.base(0, 0), 7, 7), '2026-12-09 12:00+00'), 25,
  'A courtyard fenced in by the player''s land fills itself');
select ok(pg_temp.claimed(pg_temp.u(1), pg_temp.base(0, 0), 3, 3), 'its middle is claimed');
select is((select first_claimed_at from public.claimed_cells where user_id = pg_temp.u(1) and cell = pg_temp.cell(pg_temp.base(0, 0), 3, 3)),
  '2026-12-09 12:00+00'::timestamptz, 'at the time of the walk that closed it');
select is((select count(*)::int from public.economy_ledger where user_id = pg_temp.u(1)), 0, 'Free land: nothing is paid');

-- The strip between two parallel streets: 4 cells wide and 30 long (120 cells, 1.8 ha).
select is(private.fill_pockets(pg_temp.u(1), pg_temp.ring(pg_temp.u(1), pg_temp.base(0, 1000), 32, 6), '2026-12-09 12:00+00'), 120,
  'A strip 50 m wide and 370 m long between two streets fills too');

-- Too big: a 14 × 14 hole is 196 cells, 2.9 ha.
select is(private.fill_pockets(pg_temp.u(1), pg_temp.ring(pg_temp.u(1), pg_temp.base(0, 2000), 16, 16), '2026-12-09 12:00+00'), 0,
  'A pocket bigger than 2 ha stays: walk it or reclaim it');
select ok(not pg_temp.claimed(pg_temp.u(1), pg_temp.base(0, 2000), 8, 8), 'its middle is still in the Mist');

-- Open: the courtyard's ring with a gap in it.
select pg_temp.ring(pg_temp.u(1), pg_temp.base(0, 3000), 7, 7);
delete from public.claimed_cells where user_id = pg_temp.u(1) and cell = pg_temp.cell(pg_temp.base(0, 3000), 3, 0);
select is(private.fill_pockets(pg_temp.u(1), array[pg_temp.cell(pg_temp.base(0, 3000), 0, 3), pg_temp.cell(pg_temp.base(0, 3000), 2, 0)],
    '2026-12-09 12:00+00'), 0,
  'An area open to the Mist doesn''t fill');

-- Lost land: a courtyard where a surge took a cell.
select pg_temp.ring(pg_temp.u(1), pg_temp.base(0, 4000), 7, 7);
insert into public.surge_lost_cells (user_id, week, cell, first_claimed_at)
values (pg_temp.u(1), '2026-12-07', pg_temp.cell(pg_temp.base(0, 4000), 3, 3), '2026-11-01');
select is(private.fill_pockets(pg_temp.u(1), array[pg_temp.cell(pg_temp.base(0, 4000), 0, 3)], '2026-12-09 12:00+00'), 0,
  'A pocket holding land a surge took stays for the army');

select has_function('private', 'claim_walk', array['uuid', 'text', 'timestamp with time zone', 'timestamp with time zone', 'text'],
  'The walk''s claim is kept as private.claim_walk');
select ok(position('fill_pockets' in pg_get_functiondef('private.claim_settled(uuid, text, timestamptz, timestamptz, text)'::regprocedure)) > 0,
  'and private.claim_settled fills the pockets after it');

-- ---------------------------------------------------------------------------
-- News (e02)
-- ---------------------------------------------------------------------------

-- A quarry on land claimed today, one on land claimed long ago, and a chest opened today.
insert into public.claimed_cells (user_id, cell, first_claimed_at) values
  (pg_temp.u(2), pg_temp.base(5000, 0), now() - interval '1 hour'),
  (pg_temp.u(2), pg_temp.base(5000, 200), now() - interval '30 days');
insert into public.sites (id, kind, subtype, name, geom, cell, area) values
  ('mine:quarry:1:new', 'mine', 'quarry', 'Old Quarry', extensions.st_setsrid(extensions.st_makepoint(19.935, 50.1), 4326), pg_temp.base(5000, 0), 1),
  ('mine:quarry:1:old', 'mine', 'quarry', null, extensions.st_setsrid(extensions.st_makepoint(19.94, 50.1), 4326), pg_temp.base(5000, 200), 1);
insert into public.detour_offers (user_id, game_day, slot, spot_id, spot_kind, name, geom, anchor, band, off_route_m, added_m, added_min,
  reward_kind, reward, xp, valid_from, valid_until, created_at, collected_at, collected_ref)
values (pg_temp.u(2), current_date, 1, 1, 'park', 'Planty', extensions.st_setsrid(extensions.st_makepoint(19.935, 50.1), 4326),
  extensions.st_setsrid(extensions.st_makepoint(19.935, 50.1), 4326), 'short', 80, 160, 2,
  'crystal', '{"gold": 120, "crystal": 2}', 30, now() - interval '1 day', now() + interval '1 day', now() - interval '1 day',
  now() - interval '10 minutes', 'batch-1');

select pg_temp.act_as(pg_temp.u(2));
select is((select jsonb_agg(m ->> 'id') from jsonb_array_elements(public.get_news() -> 'mines') m), '["mine:quarry:1:new"]'::jsonb,
  'News lists the mines that came onto the player''s land in the last week');
select is((public.get_news() -> 'mines' -> 0) - 'at' - 'lat' - 'lng' - 'reward',
  '{"id": "mine:quarry:1:new", "subtype": "quarry", "name": "Old Quarry"}'::jsonb, 'with their names');
select is((public.get_news() -> 'chests' -> 0) - 'at' - 'id',
  '{"name": "Planty", "rewardKind": "crystal", "reward": {"gold": 120, "crystal": 2}, "xp": 30}'::jsonb,
  'and the chests they opened, with what was inside');
reset role;
select set_config('request.jwt.claims', '', true);

select throws_ok($$select public.get_news()$$, '42501', 'Not signed in', 'News needs a signed-in player');

select * from finish();
rollback;
