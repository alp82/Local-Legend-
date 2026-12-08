-- pgTAP tests for Mist camps (monster lairs) and marches: where lairs appear,
-- every game day, their Defense and loot, sending an army (and every way it
-- can't be sent), the fight on arrival (losses, loot paid once, Archers never
-- lost, a defeat), leading the charge, the army coming home, the surge bringing
-- armies home first, the public API, privileges, and the lairs' hidden
-- scenarios: what the player sees by Watchtower level, a trap, a hoard.
-- Run with: npx supabase test db
begin;

select plan(53);

-- Every lair is an ordinary one here, so its Defense and loot are the tier's.
create or replace function private.lair_settings(out scenarios jsonb, out intel jsonb)
language sql
immutable
set search_path = ''
as $$
  select
    '[{"id": "ordinary", "weight": 1, "defense": 1,   "loot": 1,   "xp": 1},
      {"id": "hoard",    "weight": 0, "defense": 1.2, "loot": 2.5, "xp": 1},
      {"id": "sleeping", "weight": 0, "defense": 0.5, "loot": 1,   "xp": 1},
      {"id": "empty",    "weight": 0, "defense": 0.3, "loot": 0,   "xp": 0.5},
      {"id": "warhost",  "weight": 0, "defense": 2.5, "loot": 1.5, "xp": 2},
      {"id": "trap",     "weight": 0, "defense": 0.8, "loot": 0,   "xp": 0, "trapLoss": 0.5}]'::jsonb,
    '[4, 3, 3, 2, 2, 1, 1, 1]'::jsonb
$$;

-- The tiers before the balance pass (docs/balance.md), which the numbers below
-- were worked out with. Defense and loot still compound with the Keep.
create or replace function private.camp_settings(
  out tiers jsonb, out keep_defense_growth numeric, out keep_loot_growth numeric, out spot_kinds text[],
  out min_apart_m numeric, out unit_speed_kmh jsonb, out win_loss_scale numeric, out win_loss_min numeric,
  out win_loss_max numeric, out defeat_loss numeric, out never_lost text[], out lead_radius_m numeric, out lead_bonus numeric)
language sql
immutable
set search_path = ''
as $$
  select
    '[{"tier": 1, "kind": "raiders", "minM": 300, "maxM": 900, "defense": 45,
       "loot": {"gold": 400, "wood": 5, "stone": 5, "crystal": 0, "gems": 0, "xp": 40}},
      {"tier": 2, "kind": "warband", "minM": 700, "maxM": 1600, "defense": 150,
       "loot": {"gold": 900, "wood": 12, "stone": 12, "crystal": 1, "gems": 0, "xp": 90}},
      {"tier": 3, "kind": "stronghold", "minM": 1200, "maxM": 2500, "defense": 400,
       "loot": {"gold": 2000, "wood": 25, "stone": 25, "crystal": 3, "gems": 1, "xp": 200}}]'::jsonb,
    0.4, 0.25,
    array['place', 'park', 'square', 'path'],
    250,
    '{"pikeman": 4, "archer": 4, "knight": 8, "battlemage": 4, "angel": 12}'::jsonb,
    0.25, 0.03, 0.25, 0.35,
    array['archer'],
    100, 0.25
$$;

insert into auth.users (id, aud, role, is_anonymous)
select ('e1000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 6) as i;

-- e01: placement, sending, the fight, coming home, a defeat. e02: leading the
-- charge. e03: the surge brings the army home first. e04: privileges. e05: the
-- public API. e06: scenarios. Each lives 10 km from the others, so their camps
-- never mix.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('e1000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

create function pg_temp.r(n int)
returns uuid
language sql
immutable
as $$
  select ('f1000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- A point n meters north and e meters east of a fixed spot in Kraków.
create function pg_temp.geom(n float8, e float8)
returns extensions.geometry
language sql
immutable
as $$
  select extensions.st_setsrid(extensions.st_makepoint(
    19.935 + e / (111320.0 * cos(radians(50.057))), 50.057 + n / 111320.0), 4326)
$$;

create function pg_temp.cell_at(n float8, e float8)
returns bigint
language sql
immutable
as $$
  select private.tile_of(extensions.st_transform(pg_temp.geom(n, e), 3857), 21)
$$;

-- Makes the player's economy and claims their home cell at (n, e).
create function pg_temp.home(who uuid, n float8, e float8)
returns void
language sql
as $$
  select private.ensure_economy(who);
  insert into public.claimed_cells (user_id, cell, first_claimed_at) values (who, pg_temp.cell_at(n, e), '2026-12-01');
  select private.fix_homes(who);
$$;

create function pg_temp.spot(id bigint, kind text, name text, n float8, e float8)
returns void
language sql
as $$
  insert into public.detour_spots (id, area, kind, subtype, name, geom) values (id, 1, kind, null, name, pg_temp.geom(n, e));
$$;

create function pg_temp.troops(who uuid, unit text, n int)
returns void
language sql
as $$
  insert into public.player_garrison (user_id, unit, count) values (who, unit, n)
  on conflict (user_id, unit) do update set count = excluded.count;
$$;

create function pg_temp.camp(who uuid, t int)
returns public.mist_camps
language sql
as $$
  select * from public.mist_camps where user_id = who and tier = t order by day desc limit 1
$$;

create function pg_temp.count(who uuid, p_unit text)
returns int
language sql
as $$
  select coalesce((select g.count from public.player_garrison g where g.user_id = who and g.unit = p_unit), 0)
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

-- Wednesday, December 9, 2026 (game week of Monday, December 7), UTC.
create function pg_temp.t(minutes int default 0)
returns timestamptz
language sql
immutable
as $$
  select '2026-12-09 12:00 UTC'::timestamptz + make_interval(mins => minutes)
$$;

-- ---------------------------------------------------------------------------
-- Placement (e01)
-- ---------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(1), 0, 0);
select pg_temp.spot(101, 'place', 'Old Mill', 800, 0);
select pg_temp.spot(102, 'place', 'Rondo', 0, 1000);
select pg_temp.spot(103, 'park', 'Big Park', -1800, 0);
select pg_temp.spot(104, 'place', 'Claimed Corner', 0, -600);
select pg_temp.spot(105, 'street', null, 500, 0);
select pg_temp.spot(106, 'place', 'Too Close', 100, 0);
-- The player already holds the corner, so it's not under the Mist.
insert into public.claimed_cells (user_id, cell, first_claimed_at) values (pg_temp.u(1), pg_temp.cell_at(0, -600), '2026-12-01');

select private.ensure_camps(pg_temp.u(1), pg_temp.t());

select is((select array_agg(spot_id order by tier) from public.mist_camps where user_id = pg_temp.u(1)), array[101, 102, 103]::bigint[],
  'One camp per tier, each at an unclaimed spot of a camp kind within its distance from home');
select is((select array_agg(kind order by tier) from public.mist_camps where user_id = pg_temp.u(1)), array['raiders', 'warband', 'stronghold'],
  'Raiders, a warband and a stronghold');
select is((select array_agg(defense order by tier) from public.mist_camps where user_id = pg_temp.u(1)), array[45, 150, 400]::numeric[],
  'Defense at Keep level 1');
select is((pg_temp.camp(pg_temp.u(1), 1)).loot, '{"gold": 400, "wood": 5, "stone": 5, "crystal": 0, "gems": 0, "xp": 40}'::jsonb,
  'Loot at Keep level 1');
select ok((pg_temp.camp(pg_temp.u(1), 1)).distance_m between 790 and 810, 'The distance from home is in meters');
select is((pg_temp.camp(pg_temp.u(1), 1)).day, '2026-12-09'::date, 'Lairs belong to the game day');

select private.ensure_camps(pg_temp.u(1), pg_temp.t(60));
select is((select count(*)::int from public.mist_camps where user_id = pg_temp.u(1)), 3, 'A second call on the same day adds none');

insert into public.player_buildings (user_id, building, level) values (pg_temp.u(1), 'keep', 3);
select private.ensure_camps(pg_temp.u(1), pg_temp.t(24 * 60));
select is((select array_agg(defense order by tier) from public.mist_camps where user_id = pg_temp.u(1) and day = '2026-12-10'),
  array[88, 294, 784]::numeric[], 'The next day''s lairs are placed anew, stronger with a Keep at level 3 (1.4 squared)');
delete from public.mist_camps where user_id = pg_temp.u(1) and day = '2026-12-10';
delete from public.player_buildings where user_id = pg_temp.u(1);

-- ---------------------------------------------------------------------------
-- Sending (e01)
-- ---------------------------------------------------------------------------

select pg_temp.troops(pg_temp.u(1), 'pikeman', 40);
select pg_temp.troops(pg_temp.u(1), 'archer', 10);

select is(pg_temp.outcome(private.send_army(pg_temp.u(1), (pg_temp.camp(pg_temp.u(1), 1)).id, '{}', pg_temp.r(1), pg_temp.t())),
  'no_units', 'An army needs units');
select is(private.send_army(pg_temp.u(1), (pg_temp.camp(pg_temp.u(1), 1)).id, '{"pikeman": 50}', pg_temp.r(2), pg_temp.t()) ->> 'available',
  '40', 'No more than the garrison has');
select throws_ok($$select private.send_army(pg_temp.u(1), (pg_temp.camp(pg_temp.u(1), 1)).id, '{"dragon": 1}', pg_temp.r(3), pg_temp.t())$$,
  '22023', null, 'Only units in the rules');
select throws_ok($$select private.send_army(pg_temp.u(1), (pg_temp.camp(pg_temp.u(1), 1)).id, '{"pikeman": 1.5}', pg_temp.r(3), pg_temp.t())$$,
  '22023', null, 'Whole units only');
select is(pg_temp.outcome(private.send_army(pg_temp.u(1), 999999, '{"pikeman": 1}', pg_temp.r(4), pg_temp.t())),
  'no_camp', 'Only the player''s own camps');

select is(pg_temp.outcome(private.send_army(pg_temp.u(1), (pg_temp.camp(pg_temp.u(1), 1)).id, '{"pikeman": 40}', pg_temp.r(5), pg_temp.t())),
  'ok', 'Sends 40 Pikemen against the raiders');
select is(pg_temp.count(pg_temp.u(1), 'pikeman'), 0, 'They leave the garrison');
select ok((select arrive_at - departed_at from public.marches where request_id = pg_temp.r(5)) between interval '11 minutes 40 seconds' and interval '12 minutes 20 seconds',
  '800 m at 4 km/h takes about 12 minutes');
select is((select (return_at - departed_at) - 2 * (arrive_at - departed_at) from public.marches where request_id = pg_temp.r(5)), interval '0',
  'and as long to come back');
select is((private.send_army(pg_temp.u(1), (pg_temp.camp(pg_temp.u(1), 1)).id, '{"pikeman": 40}', pg_temp.r(5), pg_temp.t(1)) ->> 'duplicate'),
  'true', 'A retried request returns the same march');
select is(pg_temp.outcome(private.send_army(pg_temp.u(1), (pg_temp.camp(pg_temp.u(1), 2)).id, '{"archer": 5}', pg_temp.r(6), pg_temp.t(2))),
  'army_away', 'One march at a time');
select is((private.surge_numbers(pg_temp.u(1), '2026-12-07') ->> 'garrisonPower')::numeric, 30::numeric,
  'Units on the march don''t defend against a surge: only the 10 Archers count (3 each)');

-- ---------------------------------------------------------------------------
-- The fight and coming home (e01)
-- ---------------------------------------------------------------------------

select private.settle_marches(pg_temp.u(1), pg_temp.t(11));
select ok((select fought_at is null from public.marches where request_id = pg_temp.r(5)), 'No fight before the army arrives');

select private.settle_marches(pg_temp.u(1), pg_temp.t(13));
select is((select result - 'lossShare' from public.marches where request_id = pg_temp.r(5)),
  jsonb_build_object('won', true, 'attack', 80, 'defense', 45, 'led', false, 'lost', jsonb_build_object('pikeman', 3),
    'loot', (pg_temp.camp(pg_temp.u(1), 1)).loot, 'scenario', 'ordinary', 'trap', false),
  'Attack 80 beats Defense 45; a quarter of (45/80)² of the Pikemen fall (3)');
select is((select gold::int from public.economy_ledger where user_id = pg_temp.u(1) and reason = 'camp'), 400, 'The loot is paid');
select ok((pg_temp.camp(pg_temp.u(1), 1)).defeated_at is not null, 'The camp is defeated');
select is(pg_temp.count(pg_temp.u(1), 'pikeman'), 0, 'The survivors are still marching home');

select private.settle_marches(pg_temp.u(1), pg_temp.t(25));
select private.settle_marches(pg_temp.u(1), pg_temp.t(26));
select is(pg_temp.count(pg_temp.u(1), 'pikeman'), 37, 'Home again: 37 Pikemen');
select is((select count(*)::int from public.economy_ledger where user_id = pg_temp.u(1) and reason = 'camp'), 1, 'The loot is paid once');
select is(pg_temp.outcome(private.send_army(pg_temp.u(1), (pg_temp.camp(pg_temp.u(1), 1)).id, '{"pikeman": 1}', pg_temp.r(7), pg_temp.t(30))),
  'camp_defeated', 'A defeated camp can''t be raided again');

-- A defeat: Attack 37 × 2 + 10 × 14 = 214 against the stronghold's 400.
select is(pg_temp.outcome(private.send_army(pg_temp.u(1), (pg_temp.camp(pg_temp.u(1), 3)).id, '{"pikeman": 37, "archer": 10}', pg_temp.r(8), pg_temp.t(30))),
  'ok', 'Sends everyone against the stronghold');
select private.settle_marches(pg_temp.u(1), pg_temp.t(30 + 60));
select is((select result -> 'lost' from public.marches where request_id = pg_temp.r(8)), '{"pikeman": 12, "archer": 0}'::jsonb,
  'A defeat loses 35% of the Pikemen and no Archers');
select is((select array[pg_temp.count(pg_temp.u(1), 'pikeman'), pg_temp.count(pg_temp.u(1), 'archer')]), array[25, 10],
  'and pays nothing; the survivors come home');
select ok((pg_temp.camp(pg_temp.u(1), 3)).defeated_at is null, 'The stronghold stands');

-- ---------------------------------------------------------------------------
-- Leading the charge (e02, 10 km east)
-- ---------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(2), 0, 10000);
select pg_temp.spot(201, 'place', 'Gate', 800, 10000);
select private.ensure_camps(pg_temp.u(2), pg_temp.t());
select pg_temp.troops(pg_temp.u(2), 'pikeman', 20);
select private.send_army(pg_temp.u(2), (pg_temp.camp(pg_temp.u(2), 1)).id, '{"pikeman": 20}', pg_temp.r(20), pg_temp.t());
-- The player walks past the camp while the army marches there.
insert into public.walk_points (user_id, session_id, batch_id, recorded_at, geom, accuracy_m)
values (pg_temp.u(2), 's', 'b', pg_temp.t(8), pg_temp.geom(840, 10000), 5);
select private.settle_marches(pg_temp.u(2), pg_temp.t(13));
select is((select result -> 'won' from public.marches where request_id = pg_temp.r(20)), 'true'::jsonb,
  'Attack 40 alone loses to 45, but leading the charge makes it 50 and wins');
select is((select result -> 'led' from public.marches where request_id = pg_temp.r(20)), 'true'::jsonb, 'The report says the player led');

-- ---------------------------------------------------------------------------
-- The surge brings armies home first (e03, 20 km east)
-- ---------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(3), 0, 20000);
select pg_temp.spot(301, 'place', 'Bridge', 600, 20000);
select private.ensure_camps(pg_temp.u(3), '2026-12-13 03:00 UTC');
select pg_temp.troops(pg_temp.u(3), 'pikeman', 30);
-- Sent at 3 a.m. on Sunday (still Saturday's game day); back at 3:18, before Monday 4 a.m.
select private.send_army(pg_temp.u(3), (pg_temp.camp(pg_temp.u(3), 1)).id, '{"pikeman": 30}', pg_temp.r(30), '2026-12-13 03:00 UTC');
select private.settle_surge(pg_temp.u(3), '2026-12-14 05:00 UTC');
select is((select (numbers ->> 'garrisonPower')::numeric from public.surge_results where user_id = pg_temp.u(3) and week = '2026-12-07'),
  156::numeric, 'The army came home before the surge was due, so its 26 survivors defend (6 each)');

-- ---------------------------------------------------------------------------
-- Privileges (e04, 30 km east)
-- ---------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(4), 0, 30000);
select pg_temp.spot(401, 'place', 'Tower', 700, 30000);
select private.ensure_camps(pg_temp.u(4), now());

select pg_temp.act_as(pg_temp.u(4));
select is((select count(*)::int from public.mist_camps), 1, 'Players read only their own camps');
select throws_ok($$select scenario from public.mist_camps$$, '42501', null, 'but not what a lair hides');
select throws_ok($$insert into public.marches (user_id, request_id, camp_id, units, attack, departed_at, arrive_at, return_at)
  values (auth.uid(), gen_random_uuid(), 1, '{}', 0, now(), now(), now())$$, '42501', null, 'Players can''t write marches');
select throws_ok($$select private.send_army(auth.uid(), 1, '{}', gen_random_uuid(), now())$$, '42501', null,
  'Players can''t call the private functions');
select set_config('role', 'postgres', true);

-- ---------------------------------------------------------------------------
-- The public API (e05, 40 km east)
-- ---------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(5), 0, 40000);
select pg_temp.spot(501, 'place', 'Square', 700, 40000);
select pg_temp.troops(pg_temp.u(5), 'pikeman', 5);

select pg_temp.act_as(pg_temp.u(5));
select is(jsonb_array_length(public.get_army() -> 'camps'), 1, 'get_army places and returns this week''s camps');
select is(pg_temp.outcome(public.send_army(((public.get_army() -> 'camps' -> 0 ->> 'id'))::bigint, '{"pikeman": 5}', pg_temp.r(50))),
  'ok', 'send_army sends the army');
select is(public.get_kingdom() -> 'army' -> 'away', '{"pikeman": 5}'::jsonb, 'get_kingdom shows the units away');
select set_config('role', 'postgres', true);

-- ---------------------------------------------------------------------------
-- Scenarios (e06, 50 km east)
-- ---------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(6), 0, 50000);
select pg_temp.spot(601, 'place', 'Cave', 800, 50000);
select private.ensure_camps(pg_temp.u(6), pg_temp.t());
-- The raiders' lair hides a trap.
update public.mist_camps set scenario = 'trap', defense = 36,
  loot = '{"gold": 0, "wood": 0, "stone": 0, "crystal": 0, "gems": 0, "xp": 0}'
where user_id = pg_temp.u(6);

select is((select array_agg(jsonb_array_length(private.lair_possible(pg_temp.camp(pg_temp.u(6), 1), l)) order by l)
           from unnest(array[0, 1, 3, 5]) l),
  array[4, 3, 2, 1], 'Four possibilities without a Watchtower, three from level 1, two from level 3, the truth alone from level 5');
select ok((select bool_and(private.lair_possible(pg_temp.camp(pg_temp.u(6), 1), l) @> '[{"scenario": "trap"}]')
           from unnest(array[0, 1, 3, 5]) l),
  'The truth is always among them');
select ok((select private.lair_possible(x.c, 0) @> private.lair_possible(x.c, 1)
             and private.lair_possible(x.c, 1) @> private.lair_possible(x.c, 3)
           from (select pg_temp.camp(pg_temp.u(6), 1) as c) x),
  'A higher Watchtower only rules possibilities out');
select is(private.lair_possible(pg_temp.camp(pg_temp.u(6), 1), 5),
  '[{"scenario": "trap", "defense": 36, "loot": {"gold": 0, "wood": 0, "stone": 0, "crystal": 0, "gems": 0, "xp": 0}}]'::jsonb,
  'Each possibility with the Defense and loot it would have: a trap looks weak (45 × 0.8)');

select is(jsonb_array_length(private.army_json(pg_temp.u(6), pg_temp.t()) -> 'camps' -> 0 -> 'possible'), 4,
  'The map shows what the lair could hide');
select is(private.army_json(pg_temp.u(6), pg_temp.t()) -> 'camps' -> 0 -> 'scenario', 'null'::jsonb, 'but not what it hides');

-- Attack 40 × 2 + 10 × 14 = 220 would beat Defense 36, but it's a trap.
select pg_temp.troops(pg_temp.u(6), 'pikeman', 40);
select pg_temp.troops(pg_temp.u(6), 'archer', 10);
select private.send_army(pg_temp.u(6), (pg_temp.camp(pg_temp.u(6), 1)).id, '{"pikeman": 40, "archer": 10}', pg_temp.r(60), pg_temp.t());
select private.settle_marches(pg_temp.u(6), pg_temp.t(13));
select is((select result - 'lossShare' - 'attack' from public.marches where request_id = pg_temp.r(60)),
  '{"won": false, "trap": true, "scenario": "trap", "defense": null, "led": false, "lost": {"pikeman": 20, "archer": 5}, "loot": null}'::jsonb,
  'A trap springs whatever the Attack: half of every unit falls, Archers too, and nothing is paid');
select ok((pg_temp.camp(pg_temp.u(6), 1)).defeated_at is not null, 'The trap is spent');
select is(private.army_json(pg_temp.u(6), pg_temp.t(13)) -> 'camps' -> 0 ->> 'scenario', 'trap', 'The fight reveals what the lair hid');

-- The next day: a treasure hoard. Attack 20 × 2 + 5 × 14 = 110 beats 45 × 1.2 = 54.
select private.settle_marches(pg_temp.u(6), pg_temp.t(30));
select private.ensure_camps(pg_temp.u(6), pg_temp.t(24 * 60));
select is((select count(*)::int from public.mist_camps where user_id = pg_temp.u(6) and day = '2026-12-10'), 1,
  'The next day brings a new lair');
update public.mist_camps set scenario = 'hoard', defense = 54,
  loot = private.lair_loot(base_loot, '{"loot": 2.5, "xp": 1}')
where user_id = pg_temp.u(6) and day = '2026-12-10';
select private.send_army(pg_temp.u(6), (pg_temp.camp(pg_temp.u(6), 1)).id, '{"pikeman": 20, "archer": 5}', pg_temp.r(61), pg_temp.t(24 * 60));
select private.settle_marches(pg_temp.u(6), pg_temp.t(24 * 60 + 13));
select is((select gold::int from public.economy_ledger where user_id = pg_temp.u(6) and reason = 'camp'), 1000,
  'A treasure hoard pays 2.5 times the spoils');

select * from finish();
rollback;
