-- pgTAP tests for unit Tier III, the defensive tier (docs/kingdom.md, "Tiers"): its rules,
-- recruiting, free promotion, and that only players whose app can show it are promoted.
-- Run with: npx supabase test db

begin;
select plan(29);

insert into auth.users (id, aud, role, is_anonymous)
select ('79000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 5) as i;

-- 01: an app that knows Tier III. 02: one that doesn't, until it updates. 03: recruiting. 04: the
-- surge and bosses. 05: an army coming home. In UTC, Wednesday December 9, 2026 unless a test says otherwise.

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('79000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

create function pg_temp.t(minutes int default 0)
returns timestamptz
language sql
immutable
as $$
  select timestamptz '2026-12-09 12:00 UTC' + make_interval(mins => minutes)
$$;

-- Gives the player resources and XP up to a Ruler level, through the ledger.
create function pg_temp.give(who uuid, gold numeric, wood numeric default 0, stone numeric default 0, ruler int default null)
returns void
language plpgsql
as $$
begin
  perform private.ensure_economy(who);
  perform private.credit(who, 'walk', 'test', gold, wood, stone, 0, 0, coalesce(
    (select (l ->> 'totalXp')::numeric from jsonb_array_elements(private.economy_rules() -> 'xp' -> 'rulerLevels') l
     where (l ->> 'level')::int = ruler) - (select ruler_xp from public.player_economy where user_id = who), 0));
end;
$$;

create function pg_temp.built(who uuid, p_building text, p_level int)
returns void
language sql
as $$
  insert into public.player_buildings (user_id, building, level) values (who, p_building, p_level)
  on conflict (user_id, building) do update set level = excluded.level;
$$;

create function pg_temp.troops(who uuid, p_unit text, n int)
returns void
language sql
as $$
  insert into public.player_garrison (user_id, unit, count) values (who, p_unit, n)
  on conflict (user_id, unit) do update set count = excluded.count;
$$;

-- The garrison without empty rows.
create function pg_temp.garrison(who uuid)
returns jsonb
language sql
as $$
  select coalesce(jsonb_object_agg(g.unit, g.count), '{}') from public.player_garrison g where g.user_id = who and g.count > 0
$$;

create function pg_temp.act_as(who uuid)
returns void
language sql
as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true)
$$;

create function pg_temp.knows(who uuid, p_tier int)
returns void
language sql
as $$
  update public.player_economy set top_tier = p_tier where user_id = who
$$;

-- ---------------------------------------------------------------------------
-- The rules
-- ---------------------------------------------------------------------------

select is(private.troop('pikeman-3') - array['name', 'recruitsPerWeek', 'cost'],
  '{"id": "pikeman", "building": "barracks", "tier": 3, "buildingLevel": 4, "rulerLevel": 14, "power": 15, "attack": 3, "defense": 15}'::jsonb,
  'With -3 a unit id is its Tier III troop');
select is(array[private.troop('pikeman-4'), private.troop('dragon-3'), private.troop('-3')], array[null, null, null]::jsonb[],
  'Other ids are no troop');
select ok(not private.troop('pikeman') ? 'tier3' and not private.troop('pikeman-2') ? 'tier3', 'The lower tiers don''t carry its numbers');
select is(
  (select jsonb_object_agg(u.key, jsonb_build_array(u.value -> 'tier3' -> 'buildingLevel', u.value -> 'tier3' -> 'rulerLevel'))
   from jsonb_each(private.economy_rules() -> 'units') u),
  '{"pikeman": [4, 14], "archer": [3, 20], "knight": [5, 26], "battlemage": [5, 29], "angel": [3, 30]}'::jsonb,
  'Each unit''s Tier III opens at its building and Ruler levels');
select ok(
  (select bool_and((u.value -> 'tier3' ->> 'attack')::int = (u.value -> 'tier2' ->> 'attack')::int
     and (u.value -> 'tier3' ->> 'defense')::int > (u.value -> 'tier2' ->> 'defense')::int
     and (u.value -> 'tier3' ->> 'power') = (u.value -> 'tier3' ->> 'defense'))
   from jsonb_each(private.economy_rules() -> 'units') u),
  'It keeps Tier II''s Attack and defends better');

-- ---------------------------------------------------------------------------
-- Promotion (01)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(1), 0, 0, 0, 13);
select pg_temp.knows(pg_temp.u(1), 3);
select pg_temp.built(pg_temp.u(1), 'barracks', 4);
select pg_temp.built(pg_temp.u(1), 'archeryRange', 2);
select pg_temp.troops(pg_temp.u(1), 'pikeman', 4);
select pg_temp.troops(pg_temp.u(1), 'pikeman-2', 6);
select pg_temp.troops(pg_temp.u(1), 'archer', 5);
select is(private.promote_troops(pg_temp.u(1), pg_temp.t()), '{"pikeman": 4, "archer": 5}'::jsonb,
  'At Ruler level 13 units still go to Tier II');
select is(pg_temp.garrison(pg_temp.u(1)), '{"pikeman-2": 10, "archer-2": 5}'::jsonb, 'and Tier II units stay');

select pg_temp.give(pg_temp.u(1), 0, 0, 0, 14);
select pg_temp.troops(pg_temp.u(1), 'pikeman', 3);
create temp table gold_before as select gold from public.player_economy where user_id = pg_temp.u(1);
select is(private.promote_troops(pg_temp.u(1), pg_temp.t(1)), '{"pikeman": 13}'::jsonb,
  'At Ruler level 14 Tier I and Tier II Pikemen both go to Tier III');
select is(pg_temp.garrison(pg_temp.u(1)), '{"pikeman-3": 13, "archer-2": 5}'::jsonb, 'Archers wait for their own levels');
select is((select gold from public.player_economy where user_id = pg_temp.u(1)), (select gold from gold_before), 'It is free');
select is(private.promote_troops(pg_temp.u(1), pg_temp.t(2)), '{}'::jsonb, 'A second call promotes nothing');
select pg_temp.troops(pg_temp.u(1), 'pikeman-2', 2);
select private.settle_marches(pg_temp.u(1), pg_temp.t(3));
select is(pg_temp.garrison(pg_temp.u(1)), '{"pikeman-3": 15, "archer-2": 5}'::jsonb, 'More units join the ones already there');

-- ---------------------------------------------------------------------------
-- An app that doesn't know Tier III (02)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(2), 0, 0, 0, 14);
select pg_temp.built(pg_temp.u(2), 'keep', 4);
select pg_temp.built(pg_temp.u(2), 'barracks', 4);
select pg_temp.troops(pg_temp.u(2), 'pikeman', 12);
select pg_temp.act_as(pg_temp.u(2));
select is(public.get_kingdom() -> 'kingdom' -> 'garrison' -> 'pikeman-2', '12'::jsonb,
  'An app that doesn''t say what it can show gets Tier II, which it knows');
select is(public.get_kingdom('UTC', 3) -> 'kingdom' -> 'garrison' -> 'pikeman-3', '12'::jsonb,
  'Once it updates and says 3, the units are promoted');
select is(public.get_kingdom('UTC') -> 'kingdom' -> 'garrison' -> 'pikeman-3', '12'::jsonb, 'They stay promoted');
reset role;
select is((select top_tier from public.player_economy where user_id = pg_temp.u(2)), 3, 'and the server remembers');
select pg_temp.act_as(pg_temp.u(2));
select lives_ok($$select public.get_kingdom('UTC', 9)$$, 'A later app that knows more tiers is fine');
reset role;
select is((select top_tier from public.player_economy where user_id = pg_temp.u(2)), 3, 'but there are only three');
select ok(not has_function_privilege('anon', 'public.get_kingdom(text, int)', 'execute'), 'Nobody signed out can load a kingdom');

-- ---------------------------------------------------------------------------
-- Recruiting (03)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(3), 10000, 0, 0, 13);
select pg_temp.built(pg_temp.u(3), 'barracks', 3);
-- Built the week before, so this week's recruits are there.
insert into public.kingdom_actions (user_id, request_id, kind, game_day, building, level, result)
values (pg_temp.u(3), gen_random_uuid(), 'build', '2026-11-30', 'barracks', 3, '{}');
select is(private.recruit(pg_temp.u(3), 'pikeman', 1, gen_random_uuid(), pg_temp.t(), 3),
  '{"ok": false, "reason": "needs_building", "unit": "pikeman", "tier": 3, "building": "barracks", "required": 4}'::jsonb,
  'Tier III needs the building''s level');
select pg_temp.built(pg_temp.u(3), 'barracks', 4);
select is(private.recruit(pg_temp.u(3), 'pikeman', 1, gen_random_uuid(), pg_temp.t(), 3),
  '{"ok": false, "reason": "ruler_level", "unit": "pikeman", "tier": 3, "required": 14, "current": 13}'::jsonb,
  'and the Ruler''s');
select pg_temp.give(pg_temp.u(3), 0, 0, 0, 14);
select is(private.recruit(pg_temp.u(3), 'pikeman', 4, gen_random_uuid(), pg_temp.t(), 3) - 'cost',
  '{"ok": true, "duplicate": false, "unit": "pikeman", "tier": 3, "count": 4, "garrison": 4}'::jsonb,
  'Then recruits arrive as Tier III');
select is((select -sum(l.gold) from public.economy_ledger l where l.user_id = pg_temp.u(3) and l.reason = 'recruit'), 440::numeric,
  'at the Tier III price');
select is(pg_temp.garrison(pg_temp.u(3)), '{"pikeman-3": 4}'::jsonb, 'and wait in the garrison');

-- ---------------------------------------------------------------------------
-- The surge and bosses (04)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(4), 0, 0, 0, 14);
select pg_temp.troops(pg_temp.u(4), 'pikeman-3', 10);
select is((private.surge_numbers(pg_temp.u(4), '2026-12-07') ->> 'garrisonPower')::numeric, 150::numeric,
  'They defend against the Mist with 15 each');
select ok(private.boss_power(pg_temp.u(4), 'pikeman') > private.boss_power(pg_temp.u(4), 'archer'),
  'A boss weak to Pikemen is weak to their Tier III too');

-- ---------------------------------------------------------------------------
-- An army coming home (05)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(5), 0, 0, 0, 14);
select pg_temp.knows(pg_temp.u(5), 3);
select pg_temp.built(pg_temp.u(5), 'barracks', 4);
select pg_temp.troops(pg_temp.u(5), 'pikeman-3', 10);
insert into public.mist_camps (user_id, week, day, tier, kind, scenario, geom, distance_m, defense, loot, base_defense, base_loot)
values (pg_temp.u(5), '2026-12-07', '2026-12-09', 1, 'raiders', 'ordinary', extensions.st_setsrid(extensions.st_point(19.9, 50), 4326),
  1000, 100, '{"gold": 0, "wood": 0, "stone": 0, "crystal": 0, "gems": 0, "xp": 0}', 100, '{}');
select is(private.send_army(pg_temp.u(5), (select id from public.mist_camps where user_id = pg_temp.u(5)),
    '{"pikeman-3": 10}', gen_random_uuid(), pg_temp.t()) ->> 'ok', 'true', 'Tier III units can march');
select private.settle_marches(pg_temp.u(5), pg_temp.t(60));
select is((select result -> 'lost' from public.marches where user_id = pg_temp.u(5)), '{"pikeman-3": 3}'::jsonb, 'They lose like any tier');
select is(pg_temp.garrison(pg_temp.u(5)), '{"pikeman-3": 7}'::jsonb, 'and the survivors come home');

select * from finish();
rollback;
