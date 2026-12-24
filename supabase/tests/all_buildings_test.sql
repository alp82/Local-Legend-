-- pgTAP tests for every building and unit (supabase/migrations/*_all_buildings.sql):
-- all thirteen buildings and five units, the Order of the Dawn's Angels, the Grail
-- Wonder's gold, harvest and frontier, the Cartographers' Guild's new-ground
-- gold, and mine upgrades.
-- Run with: npx supabase test db
begin;

select plan(27);

-- a1: recruits. a2, a3: the Grail Wonder. a4, a5: walking pay. a6: mines.
insert into auth.users (id, aud, role, is_anonymous, created_at)
select ('ab000000-0000-0000-0000-00000000000' || n)::uuid, 'authenticated', 'authenticated', true, '2026-01-01 12:00 UTC'
from generate_series(1, 6) n;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function pg_temp.u(n int)
returns uuid
language sql
immutable
as $$
  select ('ab000000-0000-0000-0000-00000000000' || n)::uuid
$$;

create function pg_temp.outcome(result jsonb)
returns text
language sql
immutable
as $$
  select case when (result ->> 'ok')::boolean then 'ok' else result ->> 'reason' end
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

create function pg_temp.cell(n float8, e float8)
returns bigint
language sql
immutable
as $$
  select private.tile_of(extensions.st_transform(pg_temp.geom(n, e), 3857), 21)
$$;

-- A construction of `building` at `level` on `day`, as private.build records it.
create function pg_temp.built(who uuid, building text, level int, day date)
returns void
language sql
as $$
  insert into public.kingdom_actions (user_id, request_id, kind, game_day, building, level, result)
  values (who, gen_random_uuid(), 'build', day, building, level, '{}'::jsonb);
  insert into public.player_buildings (user_id, building, level) values (who, building, level)
  on conflict (user_id, building) do update set level = excluded.level;
$$;

-- ---------------------------------------------------------------------------
-- Every building and unit (a1)
-- ---------------------------------------------------------------------------

select is(cardinality((private.kingdom_settings()).plots), 13, 'All thirteen buildings can be built');
select is((private.kingdom_settings()).recruitable_units, array['pikeman', 'archer', 'knight', 'battlemage', 'angel'],
  'and all five units recruited');
select is(
  (select jsonb_object_agg(u, (r -> 'units' -> u ->> 'defense')::int)
   from (select private.economy_rules() as r) x, unnest(array['pikeman', 'archer', 'knight', 'battlemage', 'angel']) u),
  '{"pikeman": 6, "archer": 3, "knight": 40, "battlemage": 12, "angel": 260}'::jsonb,
  'Melee units defend, ranged and magic units barely do');

select private.ensure_economy(pg_temp.u(1));
select is(private.recruit(pg_temp.u(1), 'angel', 1, gen_random_uuid(), now()) ->> 'reason', 'needs_building',
  'Angels need the Order of the Dawn');
select pg_temp.built(pg_temp.u(1), 'dawnGate', 1, '2026-11-02');
select pg_temp.built(pg_temp.u(1), 'dawnGate', 2, '2026-11-10');
select pg_temp.built(pg_temp.u(1), 'dawnGate', 3, '2026-11-17');
select is(
  array[private.weekly_recruits(pg_temp.u(1), 'angel', '2026-11-09'), private.weekly_recruits(pg_temp.u(1), 'angel', '2026-11-16'),
        private.weekly_recruits(pg_temp.u(1), 'angel', '2026-11-23')],
  array[1, 2, 3], 'The Order of the Dawn sends 1, 2 or 3 Angels a week by its level');
select pg_temp.built(pg_temp.u(1), 'stable', 3, '2026-11-02');
select pg_temp.built(pg_temp.u(1), 'stable', 5, '2026-11-17');
select is(
  array[private.weekly_recruits(pg_temp.u(1), 'knight', '2026-11-09'), private.weekly_recruits(pg_temp.u(1), 'knight', '2026-11-23')],
  array[5, 8], 'Knights from a level 3 Stable, 25% more a level above');
update public.player_economy set gold = 10000, gems = 5 where user_id = pg_temp.u(1);
select is(pg_temp.outcome(private.recruit(pg_temp.u(1), 'angel', 2, gen_random_uuid(), now())), 'ok',
  'Angels can be recruited');
select is((select gems from public.player_economy where user_id = pg_temp.u(1)), 1::numeric,
  'for 2 gems each');
select is(pg_temp.outcome(private.recruit(pg_temp.u(1), 'battlemage', 1, gen_random_uuid(), now())), 'needs_building',
  'Battlemages need a level 5 Mage Guild');

-- ---------------------------------------------------------------------------
-- The Grail Wonder: gold (a2) and frontier (a3)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(2));
update public.player_economy set keep_tax_paid_through = '2026-12-08' where user_id = pg_temp.u(2);
insert into public.player_buildings (user_id, building, level) values (pg_temp.u(2), 'grailWonder', 1);
select private.settle_keep_tax(pg_temp.u(2), '2026-12-09 12:00 UTC');
select is(
  (select jsonb_build_object('gold', gold, 'perDay', details -> 'perDay', 'grail', details -> 'grailPerDay')
   from public.economy_ledger where user_id = pg_temp.u(2) and reason = 'keep_tax' and ref = '2026-12-09'),
  '{"gold": 3300, "perDay": 3300, "grail": 3000}'::jsonb,
  'The Grail Wonder adds 3,000 gold a day to the Keep tax');

-- 60 frontier cells 2 km from home, and nothing to defend them.
select private.ensure_economy(pg_temp.u(3));
insert into public.claimed_cells (user_id, cell, first_claimed_at) values (pg_temp.u(3), pg_temp.cell(0, 0), '2026-12-01');
select private.fix_homes(pg_temp.u(3));
insert into public.claimed_cells (user_id, cell, first_claimed_at)
select pg_temp.u(3), pg_temp.cell(2000, i * 15), '2026-12-01' from generate_series(0, 59) i
on conflict do nothing;
select is((private.surge_numbers(pg_temp.u(3), '2026-12-07') ->> 'cellsLost')::int, 3,
  'Without the Grail, a surge that breaks through takes frontier land');
insert into public.player_buildings (user_id, building, level) values (pg_temp.u(3), 'grailWonder', 1);
select is(
  (select jsonb_build_object('held', n -> 'held', 'cellsLost', n -> 'cellsLost')
   from (select private.surge_numbers(pg_temp.u(3), '2026-12-07') as n) x),
  '{"held": false, "cellsLost": 0}'::jsonb,
  'With the Grail Wonder, a surge that breaks through takes none');

-- ---------------------------------------------------------------------------
-- Walking pay: the Cartographers' Guild and the Grail (a4, a5)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(4));
select private.ensure_economy(pg_temp.u(5));
insert into public.player_buildings (user_id, building, level) values
  (pg_temp.u(5), 'cartographersGuild', 1), (pg_temp.u(5), 'grailWonder', 1);
create temp table walk_pay as
select
  (private.pay_walk(pg_temp.u(4), 'walk-a4',
     (select jsonb_agg(jsonb_build_object('cell', pg_temp.cell(500, i * 15), 't', '2026-12-09 12:00 UTC')) from generate_series(0, 19) i),
     '[]'::jsonb) ->> 'gold')::numeric as plain,
  (private.pay_walk(pg_temp.u(5), 'walk-a5',
     (select jsonb_agg(jsonb_build_object('cell', pg_temp.cell(500, i * 15), 't', '2026-12-09 12:00 UTC')) from generate_series(0, 19) i),
     '[]'::jsonb) ->> 'gold')::numeric as bonus;
select ok((select plain > 0 from walk_pay), 'New ground pays gold');
-- The Guild's wider strip (35 m, not 30) makes each cell a shorter walk:
-- the same 20 cells are 30/35 of the distance. A walk claims more of them.
select ok((select abs(bonus / plain - 1.375 * 30 / 35) < 0.002 from walk_pay),
  'The Cartographers'' Guild adds 10% to new ground''s gold, and the Grail 25% to all of it');

-- ---------------------------------------------------------------------------
-- Mine upgrades (a6)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(6));
insert into public.sites (id, kind, subtype, name, geom, cell, area) values
  ('mine:gold_mine:ab:a', 'mine', 'gold_mine', null, pg_temp.geom(0, 0), pg_temp.cell(0, 0), 1),
  ('mine:quarry:ab:b', 'mine', 'quarry', null, pg_temp.geom(0, 400), pg_temp.cell(0, 400), 1);
insert into public.claimed_cells (user_id, cell, first_claimed_at) values (pg_temp.u(6), pg_temp.cell(0, 0), '2026-12-01');
update public.player_economy set gold = 5000, mines_paid_through = '2026-12-09', keep_tax_paid_through = '2026-12-09'
where user_id = pg_temp.u(6);

select is(private.mine_output('gold_mine', 3), '{"produces": "gold", "perDay": 300}'::jsonb,
  'A level 3 Gold Mine makes 300 gold a day');
select is(private.mine_json(pg_temp.u(6), 'mine:gold_mine:ab:a', '2026-12-09 12:00 UTC') - 'construction',
  '{"siteId": "mine:gold_mine:ab:a", "mine": "goldMine", "owned": true, "level": 1, "maxLevel": 5, "keepLevel": 1}'::jsonb,
  'A captured mine is level 1');
select is(pg_temp.outcome(private.upgrade_mine(pg_temp.u(6), 'mine:quarry:ab:b', 2, gen_random_uuid(), '2026-12-09 12:00 UTC')),
  'not_owned', 'Only a mine on the player''s land can be upgraded');
select is(
  (select jsonb_build_object('reason', r -> 'reason', 'required', r -> 'required')
   from (select private.upgrade_mine(pg_temp.u(6), 'mine:gold_mine:ab:a', 2, gen_random_uuid(), '2026-12-09 12:00 UTC') as r) x),
  '{"reason": "ruler_level", "required": 4}'::jsonb, 'Level 2 needs Ruler level 4');
update public.player_economy set ruler_xp = 600 where user_id = pg_temp.u(6);
select is(
  (select jsonb_build_object('reason', r -> 'reason', 'required', r -> 'required')
   from (select private.upgrade_mine(pg_temp.u(6), 'mine:gold_mine:ab:a', 2, gen_random_uuid(), '2026-12-09 12:00 UTC') as r) x),
  '{"reason": "keep_level", "required": 2}'::jsonb, 'and Keep level 2');
insert into public.player_buildings (user_id, building, level) values (pg_temp.u(6), 'keep', 2);
select is(
  (select jsonb_build_object('ok', r -> 'ok', 'level', r -> 'level', 'xp', r -> 'xp', 'outputPerDay', r -> 'outputPerDay')
   from (select private.upgrade_mine(pg_temp.u(6), 'mine:gold_mine:ab:a', 2, 'ab000000-0000-0000-0000-0000000000a1', '2026-12-09 12:00 UTC') as r) x),
  '{"ok": true, "level": 2, "xp": 90, "outputPerDay": 225}'::jsonb, 'The Gold Mine goes to level 2');
select is(
  (select jsonb_build_object('gold', gold, 'wood', wood, 'stone', stone) from public.player_economy where user_id = pg_temp.u(6)),
  '{"gold": 3600, "wood": 18, "stone": 32}'::jsonb, 'for 1,400 gold, 7 wood and 8 stone');
select is(private.upgrade_mine(pg_temp.u(6), 'mine:gold_mine:ab:a', 2, 'ab000000-0000-0000-0000-0000000000a1', '2026-12-09 12:00 UTC') ->> 'duplicate',
  'true', 'A retried request changes nothing');
select is(private.mine_level(pg_temp.u(6), 'mine:gold_mine:ab:a'), 2, 'The mine is level 2');
select is(pg_temp.outcome(private.build(pg_temp.u(6), 'walls', 1, gen_random_uuid(), '2026-12-09 13:00 UTC')), 'daily_limit',
  'The upgrade was the day''s construction');
select is(private.mine_json(pg_temp.u(6), 'mine:gold_mine:ab:a', '2026-12-09 13:00 UTC') -> 'construction' ->> 'open', 'false',
  'and the mine''s card knows it');
select is((private.settle_mine_output(pg_temp.u(6), '2026-12-10 12:00 UTC') ->> 'gold')::numeric, 225::numeric,
  'The next day it pays its level 2 output');
select ok(not has_function_privilege('anon', 'public.upgrade_mine(text, int, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.upgrade_mine(text, int, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.get_mine(text)', 'execute'),
  'Signed-in players can upgrade mines; anonymous callers can''t');

select * from finish();
rollback;
