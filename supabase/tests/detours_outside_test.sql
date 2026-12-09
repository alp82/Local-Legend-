-- pgTAP tests for detour offers outside the player's land: a spot in reach beyond the border
-- wins over a better one inside, and with nothing outside, offers stay inside as before.
-- Run with: npx supabase test db
begin;

select plan(3);

-- Offers come from the routes, not from home, on every day of the week.
create or replace function private.detour_home_days()
returns int[]
language sql
immutable
set search_path = ''
as $$
  select '{}'::int[]
$$;

insert into auth.users (id, aud, role, is_anonymous)
select ('e9200000-0000-0000-0000-00000000000' || i)::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 2) as i;

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('e9200000-0000-0000-0000-00000000000' || i)::uuid
$$;

-- A point n meters north and e meters east of a spot in Kraków.
create function pg_temp.geom(n float8, e float8)
returns extensions.geometry
language sql
immutable
as $$
  select extensions.st_setsrid(extensions.st_makepoint(19.935 + e / (111320.0 * cos(radians(50.057))), 50.057 + n / 111320.0), 4326)
$$;

create function pg_temp.tile(g extensions.geometry, z int)
returns bigint
language sql
immutable
as $$
  select private.tile_of(extensions.st_transform(g, 3857), z)
$$;

-- Two spots about 80 m off the route, a short detour each: a landmark to the north, which
-- would win on its own, and a park to the south.
insert into public.detour_spots (id, area, kind, subtype, name, geom) values
  (pg_temp.tile(pg_temp.geom(80, 0), 19), pg_temp.tile(pg_temp.geom(80, 0), 14), 'place', 'statue', 'Inner statue', pg_temp.geom(80, 0)),
  (pg_temp.tile(pg_temp.geom(-80, 0), 19), pg_temp.tile(pg_temp.geom(-80, 0), 14), 'park', null, 'Outer park', pg_temp.geom(-80, 0));

-- Both players walked the same spot on two days, so it's their route.
select private.ensure_economy(pg_temp.u(i)) from generate_series(1, 2) as i;
insert into public.route_tiles (user_id, tile, game_day)
select pg_temp.u(i), pg_temp.tile(pg_temp.geom(0, 0), 19), private.game_day(now(), e.time_zone) - back
from generate_series(1, 2) as i, generate_series(1, 2) as back, public.player_economy e
where e.user_id = pg_temp.u(i);

-- Player 1 holds the landmark's ground; player 2 holds both spots.
insert into public.claimed_cells (user_id, cell, first_claimed_at) values
  (pg_temp.u(1), pg_temp.tile(pg_temp.geom(80, 0), 21), now()),
  (pg_temp.u(2), pg_temp.tile(pg_temp.geom(80, 0), 21), now()),
  (pg_temp.u(2), pg_temp.tile(pg_temp.geom(-80, 0), 21), now());

select private.generate_detour_offers(pg_temp.u(i), now()) from generate_series(1, 2) as i;

select is((select name from public.detour_offers where user_id = pg_temp.u(1) and slot = 1), 'Outer park',
  'A spot outside the player''s land wins over a landmark inside it');
select is((select count(*)::int from public.detour_offers where user_id = pg_temp.u(1) and name = 'Inner statue'), 0,
  'and nothing is offered inside while something outside is in reach');
select is((select name from public.detour_offers where user_id = pg_temp.u(2) and slot = 1), 'Inner statue',
  'When the player''s land covers everything in reach, offers stay inside it');

select * from finish();
rollback;
