-- pgTAP tests for weekend bosses (docs/bosses.md): which boss comes when, where it stands,
-- loading the map around a castle, the fight and what it pays, once a weekend, and artifacts.
-- Run with: npx supabase test db
begin;

select plan(87);

insert into auth.users (id, aud, role, is_anonymous)
select ('b0550000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 13) as i;

-- 01: the city. 02: the same city, a neighbor. 03: the countryside. 04: fights. 05: a flawless
-- fight. 06: artifacts. 07: no castle. 08: nothing loaded. 09: the app's own calls. 10 to 13:
-- today's fight, which costs units; 04 and 05 fight as older apps do.

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('b0550000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

-- Saturday, December 26, 2026, noon UTC, the Rhino Brute's first weekend.
create function pg_temp.t(hours int default 0)
returns timestamptz
language sql
immutable
as $$
  select '2026-12-26 12:00 UTC'::timestamptz + make_interval(hours => hours)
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

create function pg_temp.home(who uuid, n float8, e float8)
returns void
language sql
as $$
  select private.ensure_economy(who);
  insert into public.claimed_cells (user_id, cell, first_claimed_at)
  values (who, private.tile_of(extensions.st_transform(pg_temp.pt(n, e), 3857), 21), '2026-12-01');
  select private.fix_homes(who);
$$;

create function pg_temp.place(p_id text, p_subtype text, p_name text, n float8, e float8)
returns void
language sql
as $$
  insert into public.sites (id, kind, subtype, name, geom, cell, area)
  values ('t:' || p_id, 'place', p_subtype, p_name, pg_temp.pt(n, e),
    private.tile_of(extensions.st_transform(pg_temp.pt(n, e), 3857), 21),
    private.tile_of(extensions.st_transform(pg_temp.pt(n, e), 3857), 14));
$$;

create function pg_temp.troops(who uuid, unit text, n int)
returns void
language sql
as $$
  insert into public.player_garrison (user_id, unit, count) values (who, unit, n)
  on conflict (user_id, unit) do update set count = excluded.count;
$$;

-- The areas around a point have loaded.
create function pg_temp.loaded(n float8, e float8, r float8)
returns void
language sql
as $$
  insert into public.site_areas (area, fetched_at)
  select a.area, now() from private.areas_within(pg_temp.pt(n, e), r) a
  on conflict (area) do update set fetched_at = excluded.fetched_at;
$$;

-- One fight at the boss's place, standing on it.
create function pg_temp.fight(who uuid, p_strikes text[], p_at timestamptz, p_request uuid default gen_random_uuid(), n float8 default 0, p_fight int default 1)
returns jsonb
language plpgsql
as $$
declare
  w public.boss_weekends := private.boss_weekend(who, p_at);
  b public.boss_spots;
begin
  select * into b from public.boss_spots x where x.user_id = who and x.weekend = w.weekend;
  return private.fight_boss(who, b.id, extensions.st_x(b.geom), extensions.st_y(b.geom) + n / 111320.0, 10, p_strikes, p_request, p_at, p_fight);
end;
$$;

create function pg_temp.as_player(i int)
returns void
language sql
as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(i), 'role', 'authenticated')::text, true);
$$;

-- Which boss, and when ------------------------------------------------------------------------

select is(private.boss_weekend_of(date '2026-12-21'), date '2026-12-26', 'On Monday the next weekend is the coming one');
select is(private.boss_weekend_of(date '2026-12-26'), date '2026-12-26', 'on Saturday it''s this one');
select is(private.boss_weekend_of(date '2026-12-27'), date '2026-12-26', 'and on Sunday still this one');
select results_eq(
  $$ select private.boss_of(date '2026-12-26' + 7 * i) ->> 'id' from generate_series(0, 4) i order by i $$,
  array['brute', 'goblin', 'shaman', 'elder', 'brute'], 'The four bosses take turns, a weekend each');
select is(private.boss_of(date '2026-12-19') ->> 'id', 'elder', 'A date before the first one works too');
select ok((select bool_and(private.artifact_settings() ? (b ->> 'artifact')) from private.boss_settings() s, jsonb_array_elements(s.bosses) b),
  'Every boss has an artifact');
select ok((select bool_and(private.troop(b ->> 'weakTo') is not null) from private.boss_settings() s, jsonb_array_elements(s.bosses) b),
  'and is weak to a unit that exists');

-- Where: a city -------------------------------------------------------------------------------

-- The old town, 2.5 km out: an attraction with a museum and statues around it. A lone artwork, a
-- castle 4 km the other way, a church square near home, and a monument across the town's street.
select pg_temp.place('oldtown', 'attraction', 'Old Town', 2500, 0);
select pg_temp.place('oldtown-m', 'museum', 'Town Museum', 2540, 40);
select pg_temp.place('oldtown-a', 'artwork', 'The Bell', 2470, 30);
select pg_temp.place('castle', 'castle', 'River Castle', -4000, 500);
select pg_temp.place('castle-v', 'viewpoint', 'Castle View', -4030, 530);
select pg_temp.place('near', 'monument', 'Knight''s Monument', 0, 800);
select pg_temp.place('door', 'museum', 'The Museum Next Door', 100, 100);
select pg_temp.place('nameless', 'attraction', null, -700, -700);
select pg_temp.place('lone', 'artwork', 'Lone Statue', 600, -3000);
select pg_temp.place('far', 'attraction', 'Another City', 9000, 0);

select pg_temp.home(pg_temp.u(1), 0, 0);
select pg_temp.home(pg_temp.u(2), 60, 60);

select is((private.boss_weekend(pg_temp.u(1), pg_temp.t())).picked, false, 'Its place waits for the map around the castle');
select pg_temp.loaded(0, 0, 1500);
select is((private.boss_weekend(pg_temp.u(1), pg_temp.t())).picked, false, 'all of it, not just the streets next to it');
select is_empty($$ select 1 from public.boss_spots $$, 'and there is none until then');

select pg_temp.loaded(0, 0, 5000);
select is((private.boss_weekend(pg_temp.u(1), pg_temp.t())).picked, true, 'With the map loaded it''s picked');
select is((select count(*)::int from public.boss_spots where user_id = pg_temp.u(1)), 1, 'A boss stands at one place, no more');
select ok((select name in ('Old Town', 'River Castle', 'Knight''s Monument') and distance_m between 400 and 5000
  from public.boss_spots where user_id = pg_temp.u(1)), 'and that''s a landmark with a name, within 5 km but not next door');
select throws_ok($$ insert into public.boss_spots (user_id, weekend, kind, geom, distance_m)
  values (pg_temp.u(1), '2026-12-26', 'park', pg_temp.pt(0, 900), 900) $$, '23505', null, 'A second one can''t even be stored');

-- Which landmark, over a year of weekends.
create temp table year as
select l.name, count(*)::int as times
from generate_series(0, 51) i
cross join lateral (
  select x.name from private.boss_landmarks(pg_temp.u(9), date '2026-12-26' + 7 * i, pg_temp.pt(0, 0), 400, 5000) x limit 1) l
group by l.name;
select is((select name from year order by times desc limit 1), 'Old Town', 'The busiest landmark comes up most');
select is_empty($$ select 1 from private.boss_landmarks(pg_temp.u(9), '2026-12-26', pg_temp.pt(0, 0), 400, 5000) x where x.name = 'Lone Statue' $$,
  'A lone statue is no reason to walk 3 km');
select ok(exists (select 1 from private.boss_landmarks(pg_temp.u(9), '2026-12-26', pg_temp.pt(600, -1500), 400, 5000) x where x.name = 'Lone Statue'),
  'but it will do on an easy walk');

select is_empty($$ select 1 from public.boss_spots where user_id = pg_temp.u(2) $$, 'Somebody else''s place is theirs to pick');
select private.boss_weekend(pg_temp.u(2), pg_temp.t());
select set_eq($$ select name from public.boss_spots where user_id = pg_temp.u(2) $$,
  $$ select name from public.boss_spots where user_id = pg_temp.u(1) $$, 'and a neighbor gets the same one');

select results_eq(
  $$ select b.id from public.boss_spots b where b.user_id = pg_temp.u(1) and (private.boss_weekend(pg_temp.u(1), pg_temp.t(20))).picked $$,
  $$ select b.id from public.boss_spots b where b.user_id = pg_temp.u(1) $$, 'It stays for the whole weekend');

-- The three weekends after it.
select private.boss_weekend(pg_temp.u(1), pg_temp.t(24 * 7 * i)) from generate_series(1, 3) i;
select set_eq($$ select name from public.boss_spots where user_id = pg_temp.u(1) $$,
  array['Old Town', 'River Castle', 'Knight''s Monument'], 'The next weekends bring it elsewhere, so every landmark gets a turn');

-- A castle that moves gets a new place.
create temp table before_move as select id from public.boss_spots where user_id = pg_temp.u(2);
insert into public.claimed_cells (user_id, cell, first_claimed_at)
values (pg_temp.u(2), private.tile_of(extensions.st_transform(pg_temp.pt(-2500, 0), 3857), 21), '2026-12-02');
update public.player_homes set cell = private.tile_of(extensions.st_transform(pg_temp.pt(-2500, 0), 3857), 21) where user_id = pg_temp.u(2);
select pg_temp.loaded(-2500, 0, 5000);
select private.boss_weekend(pg_temp.u(2), pg_temp.t(1));
select is((select count(*)::int from public.boss_spots b where b.user_id = pg_temp.u(2)
    and b.distance_m between extensions.st_distance(b.geom::extensions.geography, pg_temp.pt(-2500, 0)::extensions.geography) - 30
      and extensions.st_distance(b.geom::extensions.geography, pg_temp.pt(-2500, 0)::extensions.geography) + 30), 1,
  'A castle that moved gets a place around its new spot');
select is_empty($$ select 1 from public.boss_spots b join before_move m on m.id = b.id where b.user_id = pg_temp.u(2) $$, 'and the old one goes');

-- Where: the countryside ----------------------------------------------------------------------

-- Nothing but a path and a street 40 km from town.
select pg_temp.home(pg_temp.u(3), 40000, 0);
select pg_temp.loaded(40000, 0, 5000);
insert into public.detour_spots (id, area, kind, subtype, name, geom) values
  (9000001, 1, 'street', null, 'Farm Road', pg_temp.pt(40600, 0)),
  (9000002, 1, 'path', null, 'Mill Path', pg_temp.pt(40000, 900)),
  (9000003, 1, 'park', null, 'Too Close Park', pg_temp.pt(40050, 0));
select private.boss_weekend(pg_temp.u(3), pg_temp.t());
select results_eq($$ select kind, name from public.boss_spots where user_id = pg_temp.u(3) $$,
  $$ values ('path', 'Mill Path') $$, 'Without landmarks the boss waits on a path or a street near home');

delete from public.boss_weekends where user_id = pg_temp.u(3);
delete from public.detour_spots where id between 9000001 and 9000003;
insert into public.claimed_cells (user_id, cell, first_claimed_at)
values (pg_temp.u(3), private.tile_of(extensions.st_transform(pg_temp.pt(40500, 0), 3857), 21), '2026-12-02');
select private.boss_weekend(pg_temp.u(3), pg_temp.t());
select results_eq($$ select kind, distance_m between 480 and 520 from public.boss_spots where user_id = pg_temp.u(3) $$,
  $$ values ('land', true) $$, 'and with nothing on the map at all, on the player''s own streets');

-- Without a castle, or a map --------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(7));
select is(private.bosses_json(pg_temp.u(7), pg_temp.t()) ->> 'needsPlace', 'true', 'Without a castle the app has to say where to look');
select ok(private.bosses_json(pg_temp.u(7), pg_temp.t(), pg_temp.pt(0, 0)) -> 'spot' ->> 'name' is not null, 'and then its place is around there');
select is(private.bosses_json(pg_temp.u(7), pg_temp.t()) -> 'spots', jsonb_build_array(private.bosses_json(pg_temp.u(7), pg_temp.t()) -> 'spot'),
  'App versions that expect a list get a list of one');

select pg_temp.home(pg_temp.u(8), -80000, 0);
select ok((select count(*) from public.claim_boss_areas(pg_temp.u(8)) c where c.source is not null) = 6, 'Map areas are leased a few at a time');
select ok((select count(*) from public.claim_boss_areas(pg_temp.u(8)) c where c.source is null) = 6, 'A second call sees them as being fetched, and leases the next');
select is((select count(*)::int from public.claim_boss_areas(pg_temp.u(7))), 0, 'Nothing is leased once the place is picked');
-- A few failed; the others loaded, with nothing in them.
insert into public.site_areas (area, failed_at)
select a.area, now() from private.areas_within(pg_temp.pt(-80000, 0), 5000) a
on conflict (area) do update set failed_at = excluded.failed_at, lease_until = null;
select is((private.boss_weekend(pg_temp.u(8), now())).picked, true, 'Areas that don''t load don''t hold the boss up');

-- Health and Attack ---------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(4), 0, 0);
select is((private.boss_weekend(pg_temp.u(4), pg_temp.t(-48))).health, 85, 'A first boss has 85% of its 100 health');
select is(private.boss_attack(pg_temp.u(4), private.boss_of('2026-12-26')), 50, 'A new Ruler fights at 50 alone');
select pg_temp.troops(pg_temp.u(4), 'pikeman', 10);
select pg_temp.troops(pg_temp.u(4), 'archer', 1);
select is(private.boss_attack(pg_temp.u(4), private.boss_of('2026-12-26')), 94,
  'Units at home fight along, the ones it''s weak to half again as hard (50 + 10 × 2 × 1.5 + 14)');
select is(private.boss_attack(pg_temp.u(4), private.boss_of('2027-01-02')), 91, 'and another boss is weak to another unit');
select is(private.boss_health(pg_temp.u(4), 'brute'), round(0.85 * 1.2 * (50 + 20 + 14))::int, 'It has 1.2 times the player''s Attack, once that''s more');
select pg_temp.troops(pg_temp.u(4), 'pikeman-2', 2);
select is(private.boss_attack(pg_temp.u(4), private.boss_of('2026-12-26')), 103, 'Tier II counts for the weakness too');
select pg_temp.troops(pg_temp.u(4), 'pikeman-2', 1000);
select is(private.boss_health(pg_temp.u(4), 'brute'), round(0.85 * 1.2 * (50 + 20 + 14 + 3000))::int, 'and a big one makes it stronger, by the units'' plain Attack');
delete from public.player_garrison where user_id = pg_temp.u(4) and unit = 'pikeman-2';

-- The fight -----------------------------------------------------------------------------------

select is(pg_temp.fight(pg_temp.u(4), array['good'], pg_temp.t(-24)) ->> 'reason', 'closed', 'On Friday nobody can fight it yet');
select is(pg_temp.fight(pg_temp.u(4), array['good'], pg_temp.t(), n => 200) ->> 'reason', 'too_far', 'From 200 m away neither');
select is(private.fight_boss(pg_temp.u(4), 1, 19.935, 50.057, 10, array['good'], gen_random_uuid(), pg_temp.t()) ->> 'reason', 'gone',
  'Another player''s place is no place to fight');
select throws_ok($$ select pg_temp.fight(pg_temp.u(4), array['great'], pg_temp.t()) $$, '22023', 'invalid strikes', 'Only real strikes count');
select throws_ok($$ select pg_temp.fight(pg_temp.u(4), array['good', 'good', 'good', 'good', 'good', 'good'], pg_temp.t()) $$,
  '22023', 'invalid strikes', 'and no more than five');
select is_empty($$ select 1 from public.boss_fights $$, 'None of that used the weekend''s fight up');

create temp table f4 as
select pg_temp.fight(pg_temp.u(4), array['miss', 'perfect', 'good', 'good', 'good'], pg_temp.t(), '11111111-1111-1111-1111-111111111111', n => 90) as r;
select results_eq($$ select r ->> 'ok', r -> 'result' ->> 'won', (r -> 'result' ->> 'damage')::int, (r -> 'result' ->> 'pieces')::int from f4 $$,
  $$ values ('true', 'true', 94, 1) $$, 'Five strikes of a fifth of 94 each, one of them half and one half again, bring down its 85');
select results_eq($$ select r -> 'result' -> 'lost', (select sum(count)::int from public.player_garrison where user_id = pg_temp.u(4)) from f4 $$,
  $$ values ('{}'::jsonb, 11) $$, 'An app that doesn''t show units being lost loses none');
select results_eq($$ select gold::int, wood::int, crystal::int, gems::int, xp::int from public.economy_ledger where user_id = pg_temp.u(4) and reason = 'boss' $$,
  $$ values (600, 8, 3, 2, 150) $$, 'A win pays gold, materials and XP');
select is((select pieces from public.player_artifacts where user_id = pg_temp.u(4) and artifact = 'rhinoHorn'), 1, 'and a piece of the horn');
select is(pg_temp.fight(pg_temp.u(4), array['good'], pg_temp.t(), '11111111-1111-1111-1111-111111111111') ->> 'duplicate', 'true', 'Sending it again answers the same');
select is(pg_temp.fight(pg_temp.u(4), array['perfect'], pg_temp.t(24)) ->> 'reason', 'fought', 'One fight a weekend, on Sunday too');
select is((select count(*)::int from public.economy_ledger where user_id = pg_temp.u(4) and reason = 'boss'), 1, 'and one reward');
select is((select props ->> 'boss' from public.analytics_events where user_id = pg_temp.u(4) and event = 'boss_fought'), 'brute', 'The fight is counted');
select is((private.boss_weekend(pg_temp.u(4), pg_temp.t(24 * 28))).health, round(1.05 * 1.2 * private.boss_power(pg_temp.u(4), null))::int, 'The brute comes back 5% stronger');

select pg_temp.home(pg_temp.u(5), 0, 0);
select pg_temp.troops(pg_temp.u(5), 'pikeman', 10);
create temp table f5 as select pg_temp.fight(pg_temp.u(5), array['perfect', 'perfect', 'perfect', 'perfect', 'miss'], pg_temp.t()) as r;
select results_eq($$ select r -> 'result' ->> 'flawless', (r -> 'result' ->> 'pieces')::int, (r -> 'result' -> 'reward' ->> 'gold')::int from f5 $$,
  $$ values ('true', 1, 900) $$, 'All perfect until it falls is flawless: half again the loot, and one piece as always; strikes after that don''t count');
select results_eq(
  $$ select r -> 'result' ->> 'won', (r -> 'result' ->> 'pieces')::int, (r -> 'result' -> 'reward' ->> 'gold')::int
     from (select pg_temp.fight(pg_temp.u(5), array['miss', 'miss', 'miss', 'miss', 'miss'], pg_temp.t(24 * 7)) as r) x $$,
  $$ values ('false', 0, 150) $$, 'A lost fight pays a little and no piece');

-- Today's fight: eight strikes, and units lost by how far off each one was ----------------------

select is(private.boss_fight_rules(null) ->> 'strikes', '5', 'An app that doesn''t say gets the fight of older apps');
select is(private.boss_fight_rules(9) ->> 'strikes', '8', 'and one newer than the server today''s');

select pg_temp.home(pg_temp.u(10), 0, 0);
select pg_temp.troops(pg_temp.u(10), 'pikeman', 100);
select pg_temp.troops(pg_temp.u(10), 'archer', 10);
select is((private.boss_weekend(pg_temp.u(10), pg_temp.t())).health, 398, 'A first boss has 85% of 1.2 times the player''s plain Attack of 390');
select is((private.bosses_json(pg_temp.u(10), pg_temp.t()) ->> 'atRisk')::int, 100, 'Archers aren''t at risk');
select throws_ok($$ select pg_temp.fight(pg_temp.u(10), array_fill('good'::text, array[9]), pg_temp.t(), p_fight => 2) $$,
  '22023', 'invalid strikes', 'Nine strikes are too many');
select throws_ok($$ select pg_temp.fight(pg_temp.u(10), array['graze'], pg_temp.t()) $$, '22023', 'invalid strikes', 'and older apps know no grazes');
create temp table f10 as
select pg_temp.fight(pg_temp.u(10), array['perfect', 'perfect', 'graze', 'miss', 'perfect', 'perfect', 'good', 'miss'], pg_temp.t(), p_fight => 2) as r;
select results_eq($$ select r -> 'result' ->> 'won', (r -> 'result' ->> 'damage')::int, r -> 'result' -> 'lost' from f10 $$,
  $$ values ('true', 410, '{"pikeman": 9}'::jsonb) $$,
  'A graze, a miss and a good strike cost 2.5%, 5% and 1% of the units, won or not; strikes after it falls cost nothing');
select results_eq($$ select unit, count from public.player_garrison where user_id = pg_temp.u(10) order by unit $$,
  $$ values ('archer', 10), ('pikeman', 91) $$, 'and they''re gone from home');
select is((select (props ->> 'lost')::int from public.analytics_events where user_id = pg_temp.u(10) and event = 'boss_fought'), 9, 'The event counts them');

-- However strong the army, it takes five strikes.
select pg_temp.home(pg_temp.u(11), 0, 0);
select private.boss_weekend(pg_temp.u(11), pg_temp.t());
select pg_temp.troops(pg_temp.u(11), 'pikeman', 1000);
create temp table f11 as select pg_temp.fight(pg_temp.u(11), array_fill('perfect'::text, array[5]), pg_temp.t(), p_fight => 2) as r;
select results_eq($$ select r -> 'result' ->> 'won', r -> 'result' ->> 'flawless', (r -> 'result' ->> 'damage')::int, r -> 'result' -> 'lost' from f11 $$,
  $$ values ('true', 'true', 85, '{}'::jsonb) $$, 'A strike takes a fifth of its health at most, and a perfect one costs nothing');

select pg_temp.home(pg_temp.u(12), 0, 0);
select private.boss_weekend(pg_temp.u(12), pg_temp.t());
select pg_temp.troops(pg_temp.u(12), 'pikeman', 1000);
create temp table f12 as select pg_temp.fight(pg_temp.u(12), array['perfect', 'perfect', 'perfect', 'perfect', 'miss', 'miss', 'miss', 'miss'], pg_temp.t(), p_fight => 2) as r;
select results_eq($$ select r -> 'result' ->> 'won', (r -> 'result' ->> 'damage')::int, r -> 'result' -> 'lost' from f12 $$,
  $$ values ('false', 68, '{"pikeman": 200}'::jsonb) $$, 'so four perfect ones aren''t enough, and a lost fight costs units as well');

-- Who is lost.
select pg_temp.troops(pg_temp.u(13), 'pikeman', 7);
select pg_temp.troops(pg_temp.u(13), 'knight', 3);
select pg_temp.troops(pg_temp.u(13), 'archer', 50);
select is(private.boss_losses(pg_temp.u(13), 250), '{"pikeman": 3}'::jsonb, 'Each kind loses its share, and the weakest what''s left over');
select is(private.boss_losses(pg_temp.u(13), 400), '{"pikeman": 3, "knight": 1}'::jsonb, 'rounded down');
select is(private.boss_losses(pg_temp.u(13), 0), '{}'::jsonb, 'Nothing for perfect strikes');
select is(private.boss_losses(pg_temp.u(9), 400), '{}'::jsonb, 'and nothing without units');

-- Artifacts -----------------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(6), 0, 0);
insert into public.player_artifacts (user_id, artifact, pieces) values (pg_temp.u(6), 'rhinoHorn', 2), (pg_temp.u(6), 'goblinKeys', 5);
select is(private.hero_bonus(pg_temp.u(6), 'attack'), 0.06, 'Each piece of the horn gives 3% Attack, everywhere the hero''s bonus counts');
select is(private.hero_bonus(pg_temp.u(6), 'tax'), 0.15, 'Pieces count up to three');
select is(private.hero_bonus(pg_temp.u(6), 'defense'), 0::numeric, 'and only for their own bonus');
select is(private.merge_artifact(pg_temp.u(6), 'rhinoHorn', 1, now()), false, 'Two pieces don''t merge');
select is(private.merge_artifact(pg_temp.u(6), 'goblinKeys', 1, now()), true, 'Three do');
select is(private.hero_bonus(pg_temp.u(6), 'tax'), 0.35, 'The great keys give 25%, and the two pieces left still count');
select is(private.merge_artifact(pg_temp.u(6), 'goblinKeys', 1, now()), true, 'Asking again is harmless');
select results_eq($$ select pieces, stars from public.player_artifacts where user_id = pg_temp.u(6) and artifact = 'goblinKeys' $$,
  $$ values (2, 1) $$, 'and takes nothing');
select throws_ok($$ select private.merge_artifact(pg_temp.u(6), 'sock', 1, now()) $$, '22023', 'unknown artifact', 'Only real artifacts merge');

-- What the app calls --------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(9), 0, 0);
select pg_temp.as_player(9);
set local role authenticated;
select ok((public.get_bosses() -> 'spot') ? 'distanceM' and jsonb_array_length(public.get_bosses() -> 'artifacts') = 4,
  'A player sees the weekend''s boss, its place and the four artifacts');
select is(public.get_bosses() -> 'rules' ->> 'strikes', '5', 'with the fight of older apps');
select is(public.get_bosses(p_fight => 2) -> 'rules' ->> 'strikes', '8', 'or today''s, for an app that shows it');
select ok((public.fight_boss((public.get_bosses() -> 'spot' ->> 'id')::bigint, 0, 0, 5, array['good'], gen_random_uuid())) ?& array['economy', 'bosses', 'reason'],
  'A refused fight says why, with what the app shows next');
select is(public.merge_artifact('rhinoHorn', 1) ->> 'ok', 'false', 'Nothing to merge, nothing merged');
select throws_ok($$ select * from public.boss_spots $$, '42501', null, 'Players can''t read the tables');
select throws_ok($$ select * from public.claim_boss_areas(pg_temp.u(9)) $$, '42501', null, 'or lease map areas');
reset role;

select * from finish();
rollback;
