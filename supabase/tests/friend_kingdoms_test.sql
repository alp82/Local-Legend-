-- pgTAP tests for friends' kingdoms (docs/friends.md, step 2): the daily
-- picture of a player's land, who can see it and who can't, hiding it, and
-- the job that takes it.
-- Run with: npx supabase test db
begin;

select plan(38);

insert into auth.users (id, aud, role, is_anonymous)
select ('fa000000-0000-0000-0000-00000000000' || i)::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 5) as i;

create function pg_temp.u(i int) returns uuid language sql immutable as $$
  select ('fa000000-0000-0000-0000-00000000000' || i)::uuid
$$;
-- A point n meters north and e meters east of a spot in Kraków.
create function pg_temp.geom(n float8, e float8) returns extensions.geometry language sql immutable as $$
  select extensions.st_setsrid(extensions.st_makepoint(
    19.935 + e / (111320.0 * cos(radians(50.057))), 50.057 + n / 111320.0), 4326)
$$;
create function pg_temp.cell(n float8, e float8) returns bigint language sql immutable as $$
  select private.tile_of(extensions.st_transform(pg_temp.geom(n, e), 3857), 21)
$$;
create function pg_temp.as_player(i int) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(i), 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.as_admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
end;
$$;
-- A picture's land as one geometry.
create function pg_temp.land(outline jsonb) returns extensions.geometry language sql stable as $$
  select extensions.st_collect(extensions.st_setsrid(extensions.st_geomfromgeojson(f ->> 'geometry'), 4326))
  from jsonb_array_elements(outline -> 'features') f
$$;
create function pg_temp.castle(castle jsonb) returns extensions.geometry language sql stable as $$
  select extensions.st_setsrid(extensions.st_makepoint((castle ->> 0)::float8, (castle ->> 1)::float8), 4326)
$$;
create function pg_temp.meters(a extensions.geometry, b extensions.geometry) returns float8 language sql stable as $$
  select extensions.st_distance(a::extensions.geography, b::extensions.geography)
$$;

-- Player 1 first walked at 0, 0, then all the streets of a 300 m square 1 km
-- east of it, 40 m apart. Player 2 has one street. Players 3 to 5 have none.
insert into public.claimed_cells (user_id, cell, first_claimed_at)
select distinct on (c) pg_temp.u(1), c, t from (
  select pg_temp.cell(0, e) as c, '2026-12-01 10:00+00'::timestamptz as t from generate_series(0, 60, 5) e
  union all
  select pg_temp.cell(n, 1000 + e), '2026-12-02 10:00+00' from generate_series(0, 300, 40) n, generate_series(0, 300, 5) e
  union all
  select pg_temp.cell(n, 1000 + e), '2026-12-02 10:00+00' from generate_series(0, 300, 5) n, generate_series(0, 300, 300) e
) s order by c, t;
insert into public.claimed_cells (user_id, cell, first_claimed_at)
select distinct pg_temp.u(2), pg_temp.cell(2000, e), now() from generate_series(0, 400, 5) e;
select private.fix_homes(pg_temp.u(1));

select private.set_ruler(pg_temp.u(1), 'warden', 'Ada', '2026-12-10 12:00+00');
insert into public.player_state (user_id, display_name, state) values (pg_temp.u(1), 'Old name', '{}'), (pg_temp.u(2), 'Bo', '{}');
update public.player_economy set time_zone = 'Europe/Warsaw' where user_id = pg_temp.u(1);

-- Structure and privileges ---------------------------------------------------

select table_privs_are('public', 'kingdom_snapshots', 'authenticated', array[]::text[], 'players can''t read the pictures directly');
select table_privs_are('public', 'kingdom_snapshots', 'anon', array[]::text[], 'nor can signed-out users');
select table_privs_are('public', 'friend_settings', 'authenticated', array[]::text[], 'or anyone''s sharing choice');
select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.kingdom_snapshots'::regclass, 'public.friend_settings'::regclass)),
  'and row level security is on');
select ok(not has_function_privilege('anon', 'public.set_share_kingdom(boolean)', 'execute'), 'signed-out users can''t change sharing');
select ok(not has_function_privilege('authenticated', 'private.take_snapshot(uuid, timestamptz)', 'execute'),
  'players can''t take pictures themselves');

-- The picture ----------------------------------------------------------------

select private.take_snapshot(pg_temp.u(1), '2026-12-20 12:00+01');
create temp table pic as select * from public.kingdom_snapshots where user_id = pg_temp.u(1);
grant select on pic to authenticated;

select is((select game_day from pic), '2026-12-20'::date, 'A picture is of the player''s game day');
select is((select hero from pic), 'warden', 'with their hero');
select is((select array[ruler_level, keep_level] from pic), array[1, 1], 'and levels');
select is((select area_m2 from pic), (select round(private.land_area_m2(pg_temp.u(1))::numeric)), 'and their real land area');
select is((select jsonb_array_length(outline -> 'features') from pic), 2, 'Both areas are drawn');
select ok((select extensions.st_isvalid(pg_temp.land(outline)) or (select bool_and(extensions.st_isvalid(d.geom)) from extensions.st_dump(pg_temp.land(outline)) d) from pic),
  'as valid shapes');
select ok((select extensions.st_numinteriorrings(extensions.st_geomfromgeojson(outline -> 'features' -> 0 ->> 'geometry')) = 0 from pic),
  'The gaps between the streets walked are filled in');
select ok((select extensions.st_npoints(extensions.st_geomfromgeojson(outline -> 'features' -> 0 ->> 'geometry')) <= 14 from pic),
  'and the outline is coarse');
select ok((select extensions.st_contains(extensions.st_setsrid(extensions.st_geomfromgeojson(outline -> 'features' -> 0 ->> 'geometry'), 4326), pg_temp.castle(castle)) from pic),
  'The castle stands in the biggest area');
select ok((select pg_temp.meters(pg_temp.castle(castle), pg_temp.geom(150, 1150)) < 60 from pic), 'in the middle of it');
select ok((select pg_temp.meters(pg_temp.castle(castle), extensions.st_transform(private.home_point(pg_temp.u(1)), 4326)) > 900 from pic),
  'and nowhere near the real home');

-- The player's own map keeps the exact land.
select pg_temp.as_player(1);
select is((select (public.get_territory() ->> 'totalCells')::int), (select count(*)::int from public.claimed_cells where user_id = pg_temp.u(1)),
  'The player''s own map still has every cell');
select pg_temp.as_admin();

select private.take_snapshot(pg_temp.u(3), '2026-12-20 12:00+01');
select is((select jsonb_build_object('outline', outline, 'castle', castle, 'area', area_m2, 'hero', hero) from public.kingdom_snapshots where user_id = pg_temp.u(3)),
  '{"outline": {"type": "FeatureCollection", "features": []}, "castle": null, "area": 0, "hero": null}'::jsonb,
  'A player without land has an empty picture');

-- Who sees it ----------------------------------------------------------------

select pg_temp.as_admin();
delete from public.kingdom_snapshots where user_id is not null;
create temp table codes (code text);
grant all on codes to authenticated;
select pg_temp.as_player(1);
insert into codes select public.get_invite() ->> 'code';

select pg_temp.as_player(2);
select is(public.peek_invite((select code from codes)) ->> 'name', 'Ada', 'An invite carries the name picked for the Ruler');
select is(public.get_friends(), '{"friends": [], "max": 50, "shareKingdom": true}'::jsonb, 'A player starts with no friends, and shares');
select is(public.accept_invite((select code from codes)) ->> 'ok', 'true', 'Player 2 accepts');

select is((public.get_friends() -> 'friends' -> 0) - array['since', 'kingdom'],
  jsonb_build_object('id', pg_temp.u(1), 'name', 'Ada', 'color', 0, 'hidden', false, 'look', null), 'and has a friend');
select ok((select jsonb_array_length(f -> 'kingdom' -> 'outline' -> 'features') = 2 and jsonb_array_length(f -> 'kingdom' -> 'castle') = 2
    and f -> 'kingdom' ->> 'hero' = 'warden' from jsonb_array_elements(public.get_friends() -> 'friends') f),
  'whose kingdom they see at once');
select is((select array_agg(k order by k) from jsonb_object_keys(public.get_friends() -> 'friends' -> 0 -> 'kingdom') k),
  array['areaM2', 'castle', 'day', 'hero', 'keepLevel', 'outline', 'rulerLevel'], 'and nothing more than the picture');
select pg_temp.as_player(1);
select ok((select jsonb_array_length(f -> 'kingdom' -> 'outline' -> 'features') = 1 from jsonb_array_elements(public.get_friends() -> 'friends') f),
  'and player 1 sees theirs');
select pg_temp.as_player(4);
select is(public.get_friends() -> 'friends', '[]'::jsonb, 'Someone who isn''t a friend sees nothing');

-- Hiding ---------------------------------------------------------------------

select pg_temp.as_player(1);
select is(public.set_share_kingdom(false), '{"shareKingdom": false}'::jsonb, 'Player 1 hides their kingdom');
select is(public.get_friends() -> 'shareKingdom', 'false'::jsonb, 'which sticks');
select ok(public.get_friends() -> 'friends' -> 0 -> 'kingdom' -> 'castle' is not null, 'They still see their friend''s');
select pg_temp.as_player(2);
select is((select f -> 'kingdom' || jsonb_build_array(f -> 'hidden') from jsonb_array_elements(public.get_friends() -> 'friends') f), '[null, true]'::jsonb,
  'and the friend no longer sees theirs');
select throws_ok($$ select public.set_share_kingdom(null) $$, '22023', null, 'Sharing is on or off');
select pg_temp.as_player(1);
select public.set_share_kingdom(true);
select pg_temp.as_player(2);
select ok(public.get_friends() -> 'friends' -> 0 -> 'kingdom' ->> 'day' is not null, 'Sharing again shows it again');

-- The daily job --------------------------------------------------------------

select pg_temp.as_admin();
update public.kingdom_snapshots set game_day = '2026-12-19' where user_id in (pg_temp.u(1), pg_temp.u(2));
insert into public.claimed_cells (user_id, cell, first_claimed_at) select distinct pg_temp.u(2), pg_temp.cell(3000, e), now() from generate_series(0, 400, 5) e;
-- 3:30 in Warsaw is still the 19th for player 1; player 2 plays in UTC, where it's 2:30.
select is(private.take_due_snapshots('2026-12-20 03:30+01'), 0, 'Before 4 in the morning there''s nothing to do');
select is(private.take_due_snapshots('2026-12-20 04:30+01'), 1, 'After it, whoever''s day began is due');
select is(private.take_due_snapshots('2026-12-20 12:00+01'), 1, 'then the other, whose new land shows');
select is(private.take_due_snapshots('2026-12-20 18:00+01'), 0, 'Once a day is enough, and players without friends are left alone');

-- Ending it ------------------------------------------------------------------

select pg_temp.as_player(1);
select public.remove_friend(pg_temp.u(2));
select pg_temp.as_player(2);
select is(public.get_friends() -> 'friends', '[]'::jsonb, 'A friend who was removed sees nothing any more');

select * from finish();
rollback;
