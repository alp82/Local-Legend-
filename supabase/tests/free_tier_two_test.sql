-- pgTAP tests for free Tier II (docs/kingdom.md, "Tiers"): once a unit's Tier II
-- opens, its Tier I units at home become Tier II for nothing, when marches are
-- settled (so on every call that settles them), when an army comes home, and
-- right after a building level that opens it.
-- Run with: npx supabase test db

begin;
select plan(14);

insert into auth.users (id, aud, role, is_anonymous)
select ('73000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 4) as i;

-- 01: promotion at home. 02: an army coming home. 03: the surge. 04: building the level that opens it.
-- All in UTC, on Wednesday December 9, 2026 unless a test says otherwise.

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('73000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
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

-- ---------------------------------------------------------------------------
-- At home (01)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(1), 0, 0, 0, 4);
select pg_temp.built(pg_temp.u(1), 'barracks', 2);
select pg_temp.built(pg_temp.u(1), 'archeryRange', 1);
select pg_temp.troops(pg_temp.u(1), 'pikeman', 10);
select pg_temp.troops(pg_temp.u(1), 'pikeman-2', 5);
select pg_temp.troops(pg_temp.u(1), 'archer', 6);

select private.settle_marches(pg_temp.u(1), pg_temp.t());
select is(pg_temp.garrison(pg_temp.u(1)), '{"pikeman": 10, "pikeman-2": 5, "archer": 6}'::jsonb,
  'Below Ruler level 5, Barracks 2 alone keeps Pikemen at Tier I');

select pg_temp.give(pg_temp.u(1), 0, 0, 0, 5);
create temp table gold_before as select gold from public.player_economy where user_id = pg_temp.u(1);
select is(private.promote_troops(pg_temp.u(1), pg_temp.t()), '{"pikeman": 10}'::jsonb,
  'At Ruler level 5 the 10 Pikemen are promoted');
select is(pg_temp.garrison(pg_temp.u(1)), '{"pikeman-2": 15, "archer": 6}'::jsonb,
  'They join the Tier II Pikemen already there; Archers wait for their own levels');
select is((select gold from public.player_economy where user_id = pg_temp.u(1)), (select gold from gold_before),
  'for free');
select is(private.promote_troops(pg_temp.u(1), pg_temp.t(1)), '{}'::jsonb, 'A second call promotes nothing');

select pg_temp.troops(pg_temp.u(1), 'pikeman', 3);
select private.settle_marches(pg_temp.u(1), pg_temp.t(2));
select is(pg_temp.garrison(pg_temp.u(1)), '{"pikeman-2": 18, "archer": 6}'::jsonb,
  'Settling marches promotes too, so every call that settles them does');

select is(private.upgrade_units(pg_temp.u(1), 'pikeman', 1, gen_random_uuid(), pg_temp.t(3)) ->> 'reason', 'not_enough_units',
  'An app from before free promotion finds nothing to upgrade');

-- ---------------------------------------------------------------------------
-- An army coming home (02)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(2), 0, 0, 0, 4);
select pg_temp.built(pg_temp.u(2), 'barracks', 2);
select pg_temp.troops(pg_temp.u(2), 'pikeman', 10);
insert into public.mist_camps (user_id, week, day, tier, kind, scenario, geom, distance_m, defense, loot, base_defense, base_loot)
values (pg_temp.u(2), '2026-12-07', '2026-12-09', 1, 'raiders', 'ordinary', extensions.st_setsrid(extensions.st_point(19.9, 50), 4326),
  1000, 100, '{"gold": 0, "wood": 0, "stone": 0, "crystal": 0, "gems": 0, "xp": 0}', 100, '{}');
select is(private.send_army(pg_temp.u(2), (select id from public.mist_camps where user_id = pg_temp.u(2)),
    '{"pikeman": 10}', gen_random_uuid(), pg_temp.t()) ->> 'ok', 'true', 'Ten Tier I Pikemen march out');
select pg_temp.give(pg_temp.u(2), 0, 0, 0, 5);
select private.settle_marches(pg_temp.u(2), pg_temp.t(5));
select is(pg_temp.garrison(pg_temp.u(2)), '{}'::jsonb, 'Units out on a march aren''t promoted');
select private.settle_marches(pg_temp.u(2), pg_temp.t(60));
select is((select result -> 'lost' from public.marches where user_id = pg_temp.u(2)), '{"pikeman": 3}'::jsonb,
  'They lost as Tier I');
select is(pg_temp.garrison(pg_temp.u(2)), '{"pikeman-2": 7}'::jsonb, 'and the survivors come home as Tier II');

-- ---------------------------------------------------------------------------
-- The surge (03)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(3), 0, 0, 0, 5);
select pg_temp.built(pg_temp.u(3), 'barracks', 2);
select pg_temp.troops(pg_temp.u(3), 'pikeman', 10);
select private.settle_marches(pg_temp.u(3), pg_temp.t());
select is((private.surge_numbers(pg_temp.u(3), '2026-12-07') ->> 'garrisonPower')::numeric, 90::numeric,
  'Promoted Pikemen defend with Tier II power, 9 each');

-- ---------------------------------------------------------------------------
-- Building the level that opens it (04)
-- ---------------------------------------------------------------------------

select pg_temp.give(pg_temp.u(4), 5000, 50, 50, 5);
select pg_temp.built(pg_temp.u(4), 'keep', 2);
select pg_temp.built(pg_temp.u(4), 'barracks', 1);
select pg_temp.troops(pg_temp.u(4), 'pikeman', 12);
select pg_temp.act_as(pg_temp.u(4));
select is(public.build_building('barracks', 2, gen_random_uuid()) -> 'kingdom' -> 'garrison', '{"pikeman-2": 12}'::jsonb,
  'Building Barracks 2 at Ruler level 5 promotes the Pikemen in the same call');
reset role;

select ok(not has_function_privilege('authenticated', 'private.promote_troops(uuid, timestamptz)', 'execute'),
  'Players can''t call the promotion directly');

select * from finish();
rollback;
