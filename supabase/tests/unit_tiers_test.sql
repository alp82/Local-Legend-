-- pgTAP tests for unit Tier II: which tier is open (building and Ruler levels),
-- recruiting at each tier, upgrading the units a player has (the price, only
-- units at home, once per request id), and what Tier II units do in a march
-- and in the surge.
-- Run with: npx supabase test db
begin;

select plan(47);

insert into auth.users (id, aud, role, is_anonymous)
select ('71000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 5) as i;

-- 01: recruiting and upgrading. 02: marches. 03: the surge. 04: the other units' levels.
-- 05: the public API. All in UTC, on Wednesday December 9, 2026 unless a test says otherwise.

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('71000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

create function pg_temp.r(n int)
returns uuid
language sql
immutable
as $$
  select ('72000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

create function pg_temp.t(minutes int default 0)
returns timestamptz
language sql
immutable
as $$
  select timestamptz '2026-12-09 12:00 UTC' + make_interval(mins => minutes)
$$;

-- Gives the player resources and XP up to a Ruler level, through the ledger.
create function pg_temp.give(who uuid, gold numeric, crystal numeric default 0, gems numeric default 0, ruler int default null)
returns void
language plpgsql
as $$
begin
  perform private.ensure_economy(who);
  perform private.credit(who, 'walk', 'test', gold, 0, 0, crystal, gems, coalesce(
    (select (l ->> 'totalXp')::numeric from jsonb_array_elements(private.economy_rules() -> 'xp' -> 'rulerLevels') l
     where (l ->> 'level')::int = ruler) - (select ruler_xp from public.player_economy where user_id = who), 0));
end;
$$;

-- Puts a building at a level, built on a day, as build_building records it.
create function pg_temp.built(who uuid, p_building text, p_level int, p_day date default '2026-11-30')
returns void
language sql
as $$
  insert into public.player_buildings (user_id, building, level) values (who, p_building, p_level)
  on conflict (user_id, building) do update set level = excluded.level;
  insert into public.kingdom_actions (user_id, request_id, kind, game_day, building, level, result)
  values (who, gen_random_uuid(), 'build', p_day, p_building, p_level, '{}');
$$;

create function pg_temp.troops(who uuid, p_unit text, n int)
returns void
language sql
as $$
  insert into public.player_garrison (user_id, unit, count) values (who, p_unit, n)
  on conflict (user_id, unit) do update set count = excluded.count;
$$;

create function pg_temp.garrison(who uuid)
returns jsonb
language sql
as $$
  select coalesce(jsonb_object_agg(g.unit, g.count), '{}') from public.player_garrison g where g.user_id = who
$$;

create function pg_temp.gold(who uuid)
returns numeric
language sql
as $$
  select gold from public.player_economy where user_id = who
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

-- ---------------------------------------------------------------------------
-- The rules
-- ---------------------------------------------------------------------------

select is(private.troop('pikeman') - array['id', 'name', 'building', 'recruitsPerWeek', 'cost'],
  '{"tier": 1, "buildingLevel": 1, "power": 6, "attack": 2, "defense": 6}'::jsonb, 'A unit id is its Tier I troop');
select is(private.troop('pikeman-2') - array['name', 'recruitsPerWeek', 'cost', 'upgradeCost'],
  '{"id": "pikeman", "building": "barracks", "tier": 2, "buildingLevel": 2, "rulerLevel": 5, "power": 9, "attack": 3, "defense": 9}'::jsonb,
  'With -2 it is Tier II, with its own numbers');
select is(array[private.troop('pikeman-3'), private.troop('dragon'), private.troop('-2'), private.troop(null)],
  array[null, null, null, null]::jsonb[], 'Other ids are no troop');
select is(
  (select jsonb_object_agg(u.key, jsonb_build_array(u.value -> 'building', u.value -> 'tier2' -> 'buildingLevel', u.value -> 'tier2' -> 'rulerLevel'))
   from jsonb_each(private.economy_rules() -> 'units') u),
  '{"pikeman": ["barracks", 2, 5], "archer": ["archeryRange", 2, 11], "knight": ["stable", 4, 17],
    "battlemage": ["mageGuild", 5, 23], "angel": ["dawnGate", 2, 27]}'::jsonb,
  'Each unit''s Tier II opens at its building and Ruler levels');
select ok(
  (select bool_and((u.value -> 'cost' ->> r.key)::int + (u.value -> 'tier2' -> 'upgradeCost' ->> r.key)::int = (u.value -> 'tier2' -> 'cost' ->> r.key)::int)
   from jsonb_each(private.economy_rules() -> 'units') u, jsonb_each(u.value -> 'cost') r),
  'A Tier I recruit and its upgrade cost the same as a Tier II recruit');

-- ---------------------------------------------------------------------------
-- Recruiting (01)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(1), 10000, 10, 10, 4);
select pg_temp.built(pg_temp.u(1), 'barracks', 1);
select is(private.recruit(pg_temp.u(1), 'pikeman', 1, pg_temp.r(1), pg_temp.t(), 2),
  '{"ok": false, "reason": "needs_building", "unit": "pikeman", "tier": 2, "building": "barracks", "required": 2}'::jsonb,
  'Tier II needs the building''s level');
select pg_temp.built(pg_temp.u(1), 'barracks', 2, '2026-12-01');
select is(private.recruit(pg_temp.u(1), 'pikeman', 1, pg_temp.r(1), pg_temp.t(), 2),
  '{"ok": false, "reason": "ruler_level", "unit": "pikeman", "tier": 2, "required": 5, "current": 4}'::jsonb,
  'and the Ruler level');
select is(pg_temp.outcome(private.recruit(pg_temp.u(1), 'pikeman', 10, pg_temp.r(2), pg_temp.t())), 'ok',
  'Until then recruits are Tier I');
select is(pg_temp.garrison(pg_temp.u(1)), '{"pikeman": 10}'::jsonb, 'under the unit''s own id, as before tiers');

select is(private.upgrade_units(pg_temp.u(1), 'pikeman', 1, pg_temp.r(3), pg_temp.t()) ->> 'reason', 'ruler_level',
  'Upgrading needs the same levels');

select pg_temp.give(pg_temp.u(1), 0, 0, 0, 5);
create temp table before_recruit as select pg_temp.gold(pg_temp.u(1)) as gold;
select is(private.recruit(pg_temp.u(1), 'pikeman', 4, pg_temp.r(4), pg_temp.t(), 2),
  '{"ok": true, "duplicate": false, "unit": "pikeman", "tier": 2, "count": 4, "garrison": 4,
    "cost": {"gold": 320, "wood": 0, "stone": 0, "crystal": 0, "gems": 0}}'::jsonb,
  'At Barracks 2 and Ruler level 5, recruits arrive as Tier II at the Tier II price');
select is((select gold from before_recruit) - pg_temp.gold(pg_temp.u(1)), 320::numeric, 'and the gold is spent');
select is(pg_temp.garrison(pg_temp.u(1)), '{"pikeman": 10, "pikeman-2": 4}'::jsonb, 'The units already there stay Tier I');
select is(private.recruit(pg_temp.u(1), 'pikeman', 4, pg_temp.r(4), pg_temp.t(1), 2) ->> 'duplicate', 'true', 'A retry recruits nothing');
-- Barracks 1 for the week of November 30, level 2 from the next: 14 + 18, minus the 14 taken.
select is((private.recruit_pool(pg_temp.u(1), 'pikeman', '2026-12-07') ->> 'available')::int, 18,
  'Both tiers draw on the same weekly recruits');
select is(private.weekly_recruits(pg_temp.u(1), 'pikeman', '2026-12-07'), 18, 'and the Barracks'' +25% a level stays');
select is(pg_temp.outcome(private.recruit(pg_temp.u(1), 'pikeman', 1, pg_temp.r(5), pg_temp.t())), 'ok',
  'An app from before tiers still gets the Tier I unit it shows');
select throws_ok($$select private.recruit(pg_temp.u(1), 'pikeman', 1, pg_temp.r(6), pg_temp.t(), 3)$$, '22023', null,
  'There is no Tier III yet');
select throws_ok($$select private.recruit(pg_temp.u(1), 'pikeman-2', 1, pg_temp.r(6), pg_temp.t())$$, '22023', null,
  'A troop id isn''t a unit to recruit');

-- ---------------------------------------------------------------------------
-- Upgrading (01: 11 Tier I, 4 Tier II)
-- ---------------------------------------------------------------------------

truncate before_recruit;
insert into before_recruit select pg_temp.gold(pg_temp.u(1));
select is(private.upgrade_units(pg_temp.u(1), 'pikeman', 6, pg_temp.r(10), pg_temp.t()),
  '{"ok": true, "duplicate": false, "unit": "pikeman", "count": 6, "garrison": 10,
    "cost": {"gold": 120, "wood": 0, "stone": 0, "crystal": 0, "gems": 0}}'::jsonb,
  'Upgrading 6 Pikemen costs the difference, 20 gold each');
select is((select gold from before_recruit) - pg_temp.gold(pg_temp.u(1)), 120::numeric, 'and the gold is spent');
select is(pg_temp.garrison(pg_temp.u(1)), '{"pikeman": 5, "pikeman-2": 10}'::jsonb, 'They move from Tier I to Tier II');
select is(private.upgrade_units(pg_temp.u(1), 'pikeman', 6, pg_temp.r(10), pg_temp.t(1)) ->> 'duplicate', 'true', 'A retry returns the first result');
select is(pg_temp.garrison(pg_temp.u(1)), '{"pikeman": 5, "pikeman-2": 10}'::jsonb, 'and upgrades nothing more');
select is(private.upgrade_units(pg_temp.u(1), 'pikeman', 6, pg_temp.r(11), pg_temp.t()),
  '{"ok": false, "reason": "not_enough_units", "unit": "pikeman", "available": 5}'::jsonb,
  'Only the Tier I units at home can be upgraded');
select is((select sum(gold) from public.economy_ledger where user_id = pg_temp.u(1)), pg_temp.gold(pg_temp.u(1)),
  'The balance still equals the ledger');
select is((select (event, props) from public.analytics_events where user_id = pg_temp.u(1) and event = 'units_upgraded'),
  ('units_upgraded'::text, '{"unit": "pikeman", "count": 6}'::jsonb), 'An upgrade is its own analytics event');
select is((private.deed_measures(pg_temp.u(1)) ->> 'unitsRecruited')::int, 15, 'and isn''t a recruitment for the Deeds');
select is((private.kingdom_json(pg_temp.u(1), pg_temp.t()) ->> 'buildsToday')::int, 0, 'or a construction');
select throws_ok($$select private.upgrade_units(pg_temp.u(1), 'pikeman', 0, pg_temp.r(12), pg_temp.t())$$, '22023', null,
  'Upgrading needs a positive count');
select throws_ok($$select private.upgrade_units(pg_temp.u(1), 'dragon', 1, pg_temp.r(12), pg_temp.t())$$, '22023', null,
  'and a unit in the rules');

-- ---------------------------------------------------------------------------
-- Every resource of the difference counts (04)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(4), 5000, 0, 0, 27);
select pg_temp.built(pg_temp.u(4), 'dawnGate', 2);
select pg_temp.built(pg_temp.u(4), 'mageGuild', 5);
select pg_temp.troops(pg_temp.u(4), 'angel', 1);
select pg_temp.troops(pg_temp.u(4), 'battlemage', 2);
select is(private.upgrade_units(pg_temp.u(4), 'angel', 1, pg_temp.r(40), pg_temp.t()) -> 'missing', '{"gems": 1}'::jsonb,
  'An Angel''s upgrade needs its gem too');
select pg_temp.give(pg_temp.u(4), 0, 0, 1);
select is(private.upgrade_units(pg_temp.u(4), 'angel', 1, pg_temp.r(41), pg_temp.t()) -> 'cost',
  '{"gold": 1000, "wood": 0, "stone": 0, "crystal": 0, "gems": 1}'::jsonb, 'It costs 1,000 gold and a gem');
select is(private.upgrade_units(pg_temp.u(4), 'battlemage', 2, pg_temp.r(42), pg_temp.t()) -> 'cost',
  '{"gold": 500, "wood": 0, "stone": 0, "crystal": 0, "gems": 0}'::jsonb,
  'Battlemages need only the Ruler level beyond the Mage Guild 5 that trains them, and no second crystal');

-- ---------------------------------------------------------------------------
-- Marches (02)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(2));
select pg_temp.troops(pg_temp.u(2), 'pikeman', 10);
select pg_temp.troops(pg_temp.u(2), 'pikeman-2', 10);
select pg_temp.troops(pg_temp.u(2), 'archer-2', 10);
select pg_temp.troops(pg_temp.u(2), 'knight-2', 4);
insert into public.mist_camps (user_id, week, day, tier, kind, scenario, geom, distance_m, defense, loot, base_defense, base_loot)
select pg_temp.u(2), '2026-12-07', '2026-12-09', t, 'raiders', 'ordinary', extensions.st_setsrid(extensions.st_point(19.9, 50), 4326), 1000, d,
  '{"gold": 0, "wood": 0, "stone": 0, "crystal": 0, "gems": 0, "xp": 0}', d, '{}'
from (values (1, 100), (2, 5000)) as c (t, d);

select is((private.send_army(pg_temp.u(2), (select id from public.mist_camps where user_id = pg_temp.u(2) and tier = 1),
    '{"knight-2": 4}', pg_temp.r(20), pg_temp.t()) -> 'march' ->> 'attack')::numeric, 264::numeric,
  'Tier II Knights fight with 66 Attack each');
select is((select arrive_at - departed_at from public.marches where user_id = pg_temp.u(2)), interval '450 seconds',
  'and ride at a Knight''s 8 km/h');
select private.settle_marches(pg_temp.u(2), pg_temp.t(60));
select is((pg_temp.garrison(pg_temp.u(2)) ->> 'knight-2')::int, 4, 'They come home as Tier II');

select is((private.send_army(pg_temp.u(2), (select id from public.mist_camps where user_id = pg_temp.u(2) and tier = 2),
    '{"pikeman": 10, "pikeman-2": 10, "archer-2": 10}', pg_temp.r(21), pg_temp.t(60)) -> 'march' ->> 'attack')::numeric,
  (20 + 30 + 210)::numeric, 'Both tiers can march together');
select private.settle_marches(pg_temp.u(2), pg_temp.t(240));
select is((select result -> 'lost' from public.marches where user_id = pg_temp.u(2) and request_id = pg_temp.r(21)),
  '{"pikeman": 3, "pikeman-2": 3, "archer-2": 0}'::jsonb,
  'A defeat takes 35% of each tier, and never Archers of either');
select is(pg_temp.garrison(pg_temp.u(2)), '{"pikeman": 7, "pikeman-2": 7, "archer-2": 10, "knight-2": 4}'::jsonb,
  'The survivors rejoin at their own tier');

-- ---------------------------------------------------------------------------
-- The surge (03)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(3));
select pg_temp.troops(pg_temp.u(3), 'pikeman', 10);
select pg_temp.troops(pg_temp.u(3), 'pikeman-2', 10);
select pg_temp.troops(pg_temp.u(3), 'archer-2', 5);
select is((private.surge_numbers(pg_temp.u(3), '2026-12-07') ->> 'garrisonPower')::numeric, (60 + 90 + 25)::numeric,
  'Each tier defends with its own power');
select is(private.surge_numbers(pg_temp.u(3), '2026-12-07') -> 'unitsLost', '{"pikeman": 1, "pikeman-2": 1, "archer-2": 1}'::jsonb,
  'Tier II Pikemen stand firm too: 10% lost, not 20%');

-- ---------------------------------------------------------------------------
-- The public API (05)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(5), 5000, 0, 0, 5);
select pg_temp.built(pg_temp.u(5), 'barracks', 2);
select pg_temp.act_as(pg_temp.u(5));
select is(public.recruit_units('pikeman', 2, pg_temp.r(50)) -> 'kingdom' -> 'garrison', '{"pikeman": 2}'::jsonb,
  'recruit_units without a tier recruits Tier I');
select is(public.recruit_units('pikeman', 1, pg_temp.r(51), 2) -> 'kingdom' -> 'garrison', '{"pikeman-2": 3}'::jsonb,
  'and with p_tier 2, Tier II; the next call promotes the Tier I ones for free (free_tier_two_test.sql)');
select is(public.upgrade_units('pikeman', 2, pg_temp.r(52)) ->> 'reason', 'not_enough_units',
  'so upgrade_units finds none left to upgrade');
reset role;
select ok(not has_function_privilege('anon', 'public.upgrade_units(text, int, uuid)', 'execute')
    and not has_function_privilege('anon', 'public.recruit_units(text, int, uuid, int)', 'execute'),
  'Signed-out callers can''t recruit or upgrade');
select ok(not has_function_privilege('authenticated', 'private.upgrade_units(uuid, text, int, uuid, timestamptz)', 'execute')
    and not has_function_privilege('authenticated', 'private.recruit(uuid, text, int, uuid, timestamptz, int)', 'execute'),
  'and players only through the public functions');

select * from finish();
rollback;
