-- pgTAP tests for moving the castle: only onto the player's own land, once a game day, with the
-- day's open detours made again around it, and everything measured from the new place.
-- Run with: npx supabase test db
begin;

select plan(24);

insert into auth.users (id, aud, role, is_anonymous)
select ('ea000000-0000-0000-0000-00000000000' || i)::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 3) as i;

create function pg_temp.u(i int) returns uuid language sql immutable as $$
  select ('ea000000-0000-0000-0000-00000000000' || i)::uuid
$$;
-- A point n meters north and e meters east of a spot in Kraków.
create function pg_temp.lat(n float8) returns float8 language sql immutable as $$ select 50.057 + n / 111320.0 $$;
create function pg_temp.lng(e float8) returns float8 language sql immutable as $$
  select 19.935 + e / (111320.0 * cos(radians(50.057)))
$$;
create function pg_temp.geom(n float8, e float8) returns extensions.geometry language sql immutable as $$
  select extensions.st_setsrid(extensions.st_makepoint(pg_temp.lng(e), pg_temp.lat(n)), 4326)
$$;
create function pg_temp.tile(g extensions.geometry, z int) returns bigint language sql immutable as $$
  select private.tile_of(extensions.st_transform(g, 3857), z)
$$;
-- Meters from a player's castle to a point.
create function pg_temp.from_castle(u uuid, g extensions.geometry) returns float8 language sql stable as $$
  select extensions.st_distance(extensions.st_transform(private.home_point(u), 4326)::extensions.geography, g::extensions.geography)
$$;
create function pg_temp.move(i int, n float8, e float8, p_at timestamptz default '2026-12-19 12:00 Europe/Warsaw')
returns jsonb language sql as $$
  select private.move_castle(pg_temp.u(i), pg_temp.lat(n), pg_temp.lng(e), p_at)
$$;

-- Places to walk to every 60 m, around the first walk and around a street 3 km east of it.
insert into public.detour_spots (id, area, kind, subtype, name, geom)
select distinct on (pg_temp.tile(g, 19)) pg_temp.tile(g, 19), pg_temp.tile(g, 14), 'path', 'footway', null, g
from unnest(array[0, 3000]) as c, generate_series(-1800, 1800, 60) as n, generate_series(-1800, 1800, 60) as e,
  lateral (select pg_temp.geom(n, c + e) as g) p
where n * n + e * e < 1800 * 1800;
insert into public.detour_spot_areas (area, fetched_at) select distinct area, now() from public.detour_spots
on conflict (area) do update set fetched_at = now();
insert into public.detour_spot_areas (area, fetched_at)
select distinct a.area, now() from unnest(array[0, 3000]) as c,
  lateral private.detour_route_areas(extensions.st_transform(pg_temp.geom(0, c), 3857)) a
on conflict (area) do update set fetched_at = now();

-- Players 1 and 2 began at 0, 0 and later walked a street 3 km east; player 3 has no land.
select private.set_time_zone(pg_temp.u(i), 'Europe/Warsaw', '2026-12-01') from generate_series(1, 3) as i;
insert into public.claimed_cells (user_id, cell, first_claimed_at)
select distinct on (u, pg_temp.tile(pg_temp.geom(0, c + e), 21)) pg_temp.u(u), pg_temp.tile(pg_temp.geom(0, c + e), 21),
  '2026-12-01 10:00'::timestamptz + make_interval(mins => (c + e)::int)
from unnest(array[1, 2]) as u, unnest(array[0, 3000]) as c, generate_series(0, 200, 5) as e
order by u, pg_temp.tile(pg_temp.geom(0, c + e), 21), e;
select private.fix_homes(pg_temp.u(1));

-- Where it can go -----------------------------------------------------------

select ok(pg_temp.from_castle(pg_temp.u(1), pg_temp.geom(0, 0)) < 12, 'A castle begins on the first land claimed');
select is(pg_temp.move(3, 0, 0), '{"ok": false, "reason": "no_land"}'::jsonb, 'No land, no castle to move');
select is(pg_temp.move(1, 300, 3100), '{"ok": false, "reason": "not_your_land"}'::jsonb, 'It can''t go outside the player''s land');
select throws_ok($$ select private.move_castle(pg_temp.u(1), 95, 0, now()) $$, '22023', null, 'or off the map');

-- Saturday's detours, one already collected.
select private.generate_detour_offers(pg_temp.u(1), '2026-12-19 08:00 Europe/Warsaw');
select ok((select count(*) = 2 and bool_and(pg_temp.from_castle(pg_temp.u(1), geom) < 1400) from public.detour_offers where user_id = pg_temp.u(1)),
  'On a Saturday, detours go around the castle too');
select is((select array_agg(band order by slot) from public.detour_offers where user_id = pg_temp.u(1)), array['short', 'expedition'],
  'the weekend''s expedition among them');
update public.detour_offers set collected_at = '2026-12-19 10:00 Europe/Warsaw', collected_ref = 'x'
where user_id = pg_temp.u(1) and slot = 2;

create temp table moved as select pg_temp.move(1, 15, 3100) as r;
select ok((select (r ->> 'ok')::boolean and pg_temp.from_castle(pg_temp.u(1), pg_temp.geom(0, 3100)) < 20 from moved),
  'Tapping beside the street moves it to the nearest of the player''s land');
select ok((select extensions.st_distance(extensions.st_setsrid(extensions.st_makepoint((r ->> 'lng')::float8, (r ->> 'lat')::float8), 4326)::extensions.geography,
    extensions.st_transform(private.home_point(pg_temp.u(1)), 4326)::extensions.geography) < 0.1 from moved), 'and says where it stands');
select is((select (r ->> 'nextAt')::timestamptz from moved), '2026-12-20 04:00 Europe/Warsaw'::timestamptz, 'It can move again on the next game day');

-- The detours ----------------------------------------------------------------

select is((select array_agg(slot || ':' || (collected_at is not null)::text order by slot) from public.detour_offers where user_id = pg_temp.u(1)),
  array['1:false', '2:true'], 'The collected detour stays, the open one is made again in its place');
select ok((select pg_temp.from_castle(pg_temp.u(1), geom) < 200 from public.detour_offers where user_id = pg_temp.u(1) and slot = 1),
  'around the new castle');
select is((select source from public.detour_days where user_id = pg_temp.u(1) and game_day = '2026-12-19'), 'home', 'and measured from it');

-- Once a day -----------------------------------------------------------------

select is(pg_temp.move(1, 0, 0) - 'nextAt', '{"ok": false, "reason": "once_a_day"}'::jsonb, 'A second move the same day is refused');
create temp table before_retry as select array_agg(id order by id) as ids from public.detour_offers where user_id = pg_temp.u(1);
select ok((pg_temp.move(1, 0, 3100) ->> 'ok')::boolean, 'Asking for the place it stands on is fine');
select is((select array_agg(id order by id) from public.detour_offers where user_id = pg_temp.u(1)), (select ids from before_retry),
  'and changes nothing');
select is(pg_temp.move(1, 0, 0, '2026-12-20 03:30 Europe/Warsaw') ->> 'reason', 'once_a_day', 'Half past three is still the same game day');
select ok((pg_temp.move(1, 0, 0, '2026-12-20 04:30 Europe/Warsaw') ->> 'ok')::boolean, 'After 4 a.m. it can move again,');
select ok(pg_temp.from_castle(pg_temp.u(1), pg_temp.geom(0, 0)) < 12, 'also back');

-- Tomorrow's detours, seen with Far Sight, move too.
select private.generate_detour_offers(pg_temp.u(2), '2026-12-15 08:00 Europe/Warsaw');
select private.generate_detour_offers(pg_temp.u(2), '2026-12-16 04:00:01 Europe/Warsaw');
delete from public.detour_days where user_id = pg_temp.u(2) and game_day = '2026-12-16';
select pg_temp.move(2, 0, 3100, '2026-12-15 12:00 Europe/Warsaw');
select ok((select count(*) = 4 and count(distinct game_day) = 2 and bool_and(pg_temp.from_castle(pg_temp.u(2), geom) < 800)
    from public.detour_offers where user_id = pg_temp.u(2)), 'Tomorrow''s detours, already seen, are made again around it as well');
select is((select max(game_day) from public.detour_days where user_id = pg_temp.u(2)), '2026-12-15'::date, 'and today stays today');

-- Everything else follows ----------------------------------------------------

select is((select count(*)::int from public.surge_results where user_id = pg_temp.u(1)), 0, 'Moving settles no surge');

-- API ------------------------------------------------------------------------

select function_privs_are('public', 'move_castle', array['double precision', 'double precision'], 'anon', array[]::text[],
  'anon cannot move a castle');
set local role authenticated;
set local request.jwt.claims = '{"sub": "ea000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select ok((public.move_castle(pg_temp.lat(0), pg_temp.lng(0)) ->> 'ok')::boolean, 'A player moves their own castle');
select ok((select moved_at is not null and user_id = pg_temp.u(2) from public.player_homes), 'and reads when, for theirs only');
reset role;

select * from finish();
rollback;
