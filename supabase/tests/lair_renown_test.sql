-- pgTAP tests for lair renown (docs/camps.md, "Renown"): a fight won raises the
-- tier's renown, a fight lost lowers it, between 0 and the cap, and lairs are
-- placed with it: Defense, gold, wood and stone × 1.08 per point.
-- Run with: npx supabase test db

begin;
select plan(13);

insert into auth.users (id, aud, role, is_anonymous)
select ('74000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 3) as i;

-- 01: renown from fights. 02: placement with renown. 03: what the app gets.
-- Each player lives 10 km from the others, so their lairs never mix.

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('74000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

-- Wednesday, December 9, 2026, UTC.
create function pg_temp.t(minutes int default 0)
returns timestamptz
language sql
immutable
as $$
  select '2026-12-09 12:00 UTC'::timestamptz + make_interval(mins => minutes)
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

-- Makes the player's economy and claims their home cell at (n, e).
create function pg_temp.home(who uuid, n float8, e float8)
returns void
language sql
as $$
  select private.ensure_economy(who);
  insert into public.claimed_cells (user_id, cell, first_claimed_at)
  values (who, private.tile_of(extensions.st_transform(pg_temp.geom(n, e), 3857), 21), '2026-12-01');
  select private.fix_homes(who);
$$;

create function pg_temp.spot(id bigint, n float8, e float8)
returns void
language sql
as $$
  insert into public.detour_spots (id, area, kind, subtype, name, geom) values (id, 1, 'place', null, 'Spot ' || id, pg_temp.geom(n, e));
$$;

create function pg_temp.troops(who uuid, unit text, n int)
returns void
language sql
as $$
  insert into public.player_garrison (user_id, unit, count) values (who, unit, n)
  on conflict (user_id, unit) do update set count = excluded.count;
$$;

-- A lair of a tier and Defense at the player's door, to fight.
create function pg_temp.lair(who uuid, p_tier int, p_defense numeric)
returns bigint
language sql
as $$
  insert into public.mist_camps (user_id, week, day, tier, kind, scenario, geom, distance_m, defense, loot, base_defense, base_loot)
  values (who, '2026-12-07', '2026-12-09', p_tier, 'raiders', 'ordinary', extensions.st_setsrid(extensions.st_point(19.9, 50), 4326),
    1000, p_defense, '{"gold": 0, "wood": 0, "stone": 0, "crystal": 0, "gems": 0, "xp": 0}', p_defense, '{}')
  on conflict (user_id, day, tier) do update set defense = excluded.defense, defeated_at = null
  returning id;
$$;

-- Sends the units against the player's lair of a tier, and settles the march once it's home.
create function pg_temp.fight(who uuid, p_tier int, p_units jsonb, p_at timestamptz)
returns boolean
language plpgsql
as $$
declare
  v_camp bigint := (select id from public.mist_camps where user_id = who and tier = p_tier and day = '2026-12-09');
begin
  perform private.send_army(who, v_camp, p_units, gen_random_uuid(), p_at);
  perform private.settle_marches(who, p_at + interval '1 hour');
  return (select (m.result ->> 'won')::boolean from public.marches m where m.user_id = who order by m.id desc limit 1);
end;
$$;

create function pg_temp.renown(who uuid, p_tier int)
returns int
language sql
as $$
  select private.lair_renown_of(who, p_tier)
$$;

-- ---------------------------------------------------------------------------
-- Renown from fights (01)
-- ---------------------------------------------------------------------------

select is((select (step, max_renown) from private.renown_settings()), (0.08, 20)::record,
  'Each point of renown is 8%, up to 20 points');

select private.ensure_economy(pg_temp.u(1));
select pg_temp.troops(pg_temp.u(1), 'knight', 10);
select pg_temp.lair(pg_temp.u(1), 1, 100);
select pg_temp.lair(pg_temp.u(1), 2, 100000);
select is(pg_temp.renown(pg_temp.u(1), 1), 0, 'Renown starts at 0');

select ok(pg_temp.fight(pg_temp.u(1), 1, '{"knight": 10}', pg_temp.t()), 'Knights beat the raiders');
select is(pg_temp.renown(pg_temp.u(1), 1), 1, 'which raises the raiders'' renown to 1');
select ok(not pg_temp.fight(pg_temp.u(1), 2, '{"knight": 5}', pg_temp.t(120)), 'Knights lose to the warband');
select is(pg_temp.renown(pg_temp.u(1), 2), 0, 'which can''t take renown below 0');

insert into public.lair_renown (user_id, tier, renown) values (pg_temp.u(1), 2, 4)
on conflict (user_id, tier) do update set renown = excluded.renown;
select ok(not pg_temp.fight(pg_temp.u(1), 2, '{"knight": 1}', pg_temp.t(240)), 'Another lost fight');
select is(pg_temp.renown(pg_temp.u(1), 2), 3, 'takes a point of renown away');

update public.lair_renown set renown = 20 where user_id = pg_temp.u(1) and tier = 1;
select pg_temp.lair(pg_temp.u(1), 1, 1);
select ok(pg_temp.fight(pg_temp.u(1), 1, '{"knight": 1}', pg_temp.t(360)), 'A win at the cap');
select is(pg_temp.renown(pg_temp.u(1), 1), 20, 'stays at the cap');

-- ---------------------------------------------------------------------------
-- Placement with renown (02, 10 km north)
-- ---------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(2), 10000, 0);
select pg_temp.spot(201, 10800, 0);
select pg_temp.spot(202, 10000, 1000);
select pg_temp.spot(203, 8200, 0);
insert into public.lair_renown (user_id, tier, renown) values (pg_temp.u(2), 1, 10);
select private.ensure_camps(pg_temp.u(2), pg_temp.t());

select is((select array_agg(array[renown, base_defense] order by tier) from public.mist_camps where user_id = pg_temp.u(2)),
  array[array[10, 54], array[0, 120], array[0, 350]]::numeric[],
  'Raiders at renown 10 stand at 25 × 1.08^10, 54; the other tiers as the Keep alone makes them');
select is((select base_loot from public.mist_camps where user_id = pg_temp.u(2) and tier = 1),
  '{"gold": 170, "wood": 4, "stone": 4, "crystal": 0, "gems": 0, "xp": 15}'::jsonb,
  'Their gold, wood and stone grow alike; XP doesn''t');

-- ---------------------------------------------------------------------------
-- What the app gets (03)
-- ---------------------------------------------------------------------------

select is(
  (select jsonb_build_object('camp', (private.army_json(pg_temp.u(2), pg_temp.t()) -> 'camps' -> 0 -> 'renown'),
     'step', private.army_json(pg_temp.u(2), pg_temp.t()) -> 'rules' -> 'renownStep',
     'max', private.army_json(pg_temp.u(2), pg_temp.t()) -> 'rules' -> 'renownMax',
     'now', private.army_json(pg_temp.u(2), pg_temp.t()) -> 'rules' -> 'renown')),
  '{"camp": 10, "step": 0.08, "max": 20, "now": {"1": 10, "2": 0, "3": 0}}'::jsonb,
  'The army shows each lair''s renown, the step, the cap, and the renown now per tier');

select * from finish();
rollback;
