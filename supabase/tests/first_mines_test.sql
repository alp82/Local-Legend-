-- pgTAP tests for first mines (docs/map-reveal.md): the areas in reach, leasing them for a
-- new player only, waiting for them to load, picking the nearest mines once, and what a
-- player can see.
-- Run with: npx supabase test db
begin;

select plan(16);

insert into auth.users (id, aud, role, is_anonymous)
select ('e9000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 3) as i;

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('e9000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

-- A point n meters north and e meters east of a spot in Kraków.
create function pg_temp.pt(n float8, e float8)
returns extensions.geometry
language sql
immutable
as $$
  select extensions.st_setsrid(extensions.st_makepoint(
    19.935 + e / (111320.0 * cos(radians(50.057))), 50.057 + n / 111320.0), 4326)
$$;

create function pg_temp.cell(n float8, e float8)
returns bigint
language sql
immutable
as $$
  select private.tile_of(extensions.st_transform(pg_temp.pt(n, e), 3857), 21)
$$;

create function pg_temp.area(n float8, e float8)
returns bigint
language sql
immutable
as $$
  select private.tile_of(extensions.st_transform(pg_temp.pt(n, e), 3857), 14)
$$;

-- Plays one call as a player.
create function pg_temp.as_player(i int)
returns void
language sql
as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(i), 'role', 'authenticated')::text, true);
$$;

-- The areas in reach --------------------------------------------------------------------------

select ok(exists (select 1 from private.first_mine_areas(19.935, 50.057) a where a.area = pg_temp.area(0, 0)),
  'The area the player stands in is in reach');
select ok((select count(*) from private.first_mine_areas(19.935, 50.057)) between 1 and 9,
  'and only a few around it');
select ok(not exists (select 1 from private.first_mine_areas(19.935, 50.057) a where a.area = pg_temp.area(0, 5000)),
  'An area 5 km away isn''t');
select throws_ok($$ select * from private.first_mine_areas(200, 50) $$, '22023', 'invalid position',
  'A position that isn''t one is refused');

-- Kraków's areas have loaded; four mines around the spot, one too far away.
insert into public.site_areas (area, fetched_at)
select a.area, now() from private.first_mine_areas(19.935, 50.057) a
on conflict (area) do update set fetched_at = excluded.fetched_at;
insert into public.sites (id, kind, subtype, name, geom, cell, area) values
  ('mine:quarry:t:a', 'mine', 'quarry', 'Old Quarry', pg_temp.pt(0, 100), pg_temp.cell(0, 100), pg_temp.area(0, 100)),
  ('mine:sawmill:t:b', 'mine', 'sawmill', null, pg_temp.pt(300, 0), pg_temp.cell(300, 0), pg_temp.area(300, 0)),
  ('mine:gold_mine:t:c', 'mine', 'gold_mine', null, pg_temp.pt(0, -600), pg_temp.cell(0, -600), pg_temp.area(0, -600)),
  ('mine:sawmill:t:far', 'mine', 'sawmill', null, pg_temp.pt(-2000, 0), pg_temp.cell(-2000, 0), pg_temp.area(-2000, 0)),
  ('osm:node/1', 'place', 'viewpoint', 'A view', pg_temp.pt(0, 20), pg_temp.cell(0, 20), pg_temp.area(0, 20));

-- Leasing for a new player --------------------------------------------------------------------

-- Player 3 stands in Warsaw, where nothing has loaded.
select ok((select count(*) from public.claim_first_mine_areas(pg_temp.u(3), 21.01, 52.23) c where c.source is not null) between 1 and 4,
  'A new player''s areas in reach are leased for a fetch, at most four at a time');

select pg_temp.as_player(3);
set local role authenticated;
select is(public.first_mines(21.01, 52.23), '{"ready": false, "mines": []}'::jsonb,
  'While they load, nothing is picked yet');
reset role;
select is((select count(*)::int from public.player_first_mines where user_id = pg_temp.u(3)), 0, 'and nothing is kept');

-- Picking ---------------------------------------------------------------------------------------

select pg_temp.as_player(1);
set local role authenticated;
select is((select array_agg(m ->> 'id') from jsonb_array_elements(public.first_mines(19.935, 50.057) -> 'mines') m),
  array['mine:quarry:t:a', 'mine:sawmill:t:b'], 'Once loaded, the two nearest mines are picked, nearest first');
select is((public.first_mines(21.01, 52.23) -> 'mines' -> 1 ->> 'id'), 'mine:sawmill:t:b',
  'The pick is kept: asked from anywhere else, the same mines come back');
select is((public.first_mines(19.935, 50.057) -> 'mines' -> 0) - 'captured' ?& array['id', 'lng', 'lat'], true,
  'Each mine has its id and position');
select ok(not ((public.first_mines(19.935, 50.057) -> 'mines' -> 0) ? 'subtype' or (public.first_mines(19.935, 50.057) -> 'mines' -> 0) ? 'name'),
  'but not its kind or name');
reset role;

select is((select count(*)::int from public.claim_first_mine_areas(pg_temp.u(1), 21.01, 52.23)), 0,
  'A player with first mines gets no more fetches');

-- Walking onto the quarry captures it.
insert into public.claimed_cells (user_id, cell, first_claimed_at) values (pg_temp.u(1), pg_temp.cell(0, 100), now());
select pg_temp.as_player(1);
set local role authenticated;
select is((select array_agg((m ->> 'captured')::boolean) from jsonb_array_elements(public.first_mines(19.935, 50.057) -> 'mines') m),
  array[true, false], 'A mine on the player''s land shows captured');
reset role;

-- A player with land never gets first mines.
insert into public.claimed_cells (user_id, cell, first_claimed_at) values (pg_temp.u(2), pg_temp.cell(5000, 0), now());
select pg_temp.as_player(2);
set local role authenticated;
select is(public.first_mines(19.935, 50.057), '{"ready": true, "mines": []}'::jsonb,
  'A player who already has land gets none');
reset role;

-- Rights ------------------------------------------------------------------------------------------

select ok(has_function_privilege('authenticated', 'public.first_mines(float8, float8)', 'execute')
    and not has_function_privilege('anon', 'public.first_mines(float8, float8)', 'execute')
    and not has_function_privilege('authenticated', 'public.claim_first_mine_areas(uuid, float8, float8)', 'execute'),
  'Players ask for their first mines; only the Edge Function leases areas');
select ok(not has_table_privilege('authenticated', 'public.player_first_mines', 'select'),
  'Players can''t read the table');

select * from finish();
rollback;
