-- pgTAP tests for heroes: picking a hero and naming the Ruler (names, the
-- once-a-season hero change), and every hero's ability where the server
-- computes it. Players without a hero get none.
-- Run with: npx supabase test db
begin;

select plan(28);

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

insert into auth.users (id, aud, role, is_anonymous)
select ('e4000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 10) as i;

-- e01 naming and changes, e02 Treasurer, e03 Warden, e04 Builder, e05
-- Pathfinder, e06 Warlord, e07 Rider, e08 Seer, e09 no hero, e10 the API.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('e4000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

create function pg_temp.r(n int)
returns uuid
language sql
immutable
as $$
  select ('f4000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

create function pg_temp.geom(n float8, e float8)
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
  values (who, private.tile_of(extensions.st_transform(pg_temp.geom(n, e), 3857), 21), '2026-12-01');
  select private.fix_homes(who);
$$;

create function pg_temp.spot(id bigint, n float8, e float8)
returns void
language sql
as $$
  insert into public.detour_spots (id, area, kind, subtype, name, geom) values (id, 1, 'place', null, null, pg_temp.geom(n, e));
$$;

create function pg_temp.troops(who uuid, n int)
returns void
language sql
as $$
  insert into public.player_garrison (user_id, unit, count) values (who, 'pikeman', n)
  on conflict (user_id, unit) do update set count = excluded.count;
$$;

create function pg_temp.pick(who uuid, hero text)
returns jsonb
language sql
as $$
  select private.set_ruler(who, hero, 'Anna', '2026-12-09 12:00 UTC')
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

create function pg_temp.t(minutes int default 0)
returns timestamptz
language sql
immutable
as $$
  select '2026-12-09 12:00 UTC'::timestamptz + make_interval(mins => minutes)
$$;

-- ---------------------------------------------------------------------------
-- Picking and naming (e01)
-- ---------------------------------------------------------------------------

select is(pg_temp.outcome(private.set_ruler(pg_temp.u(1), 'wayfinder', 'A', pg_temp.t())), 'bad_name', 'A name has 2 letters or more');
select is(pg_temp.outcome(private.set_ruler(pg_temp.u(1), 'wayfinder', 'R2D2', pg_temp.t())), 'bad_name', 'Letters only');
select is(pg_temp.outcome(private.set_ruler(pg_temp.u(1), 'wayfinder', 'Bartholomew Montgomery', pg_temp.t())), 'bad_name', 'At most 20 characters');
select throws_ok($$select private.set_ruler(pg_temp.u(1), 'dragon', 'Anna', pg_temp.t())$$, '22023', null, 'Only the 8 heroes');

select is(private.set_ruler(pg_temp.u(1), 'wayfinder', '  Anna   Maria ', pg_temp.t()) -> 'ruler' ->> 'name', 'Anna Maria',
  'Picks the Wayfinder; spaces are tidied');
select is(private.ruler_json(pg_temp.u(1), pg_temp.t()) ->> 'title', 'Wayfinder', 'The Ruler is Anna Maria the Wayfinder');
select is(pg_temp.outcome(private.set_ruler(pg_temp.u(1), 'warden', 'Anna Maria', pg_temp.t(60))), 'hero_locked',
  'The hero can''t change again this season');
select is(private.set_ruler(pg_temp.u(1), 'wayfinder', 'Zoë O''Neil-Brontë', pg_temp.t(60)) -> 'ruler' ->> 'name', 'Zoë O''Neil-Brontë',
  'The name can change any time, with accents, apostrophes and hyphens');
select is(private.ruler_json(pg_temp.u(1), pg_temp.t()) ->> 'nextHeroChangeOn', '2027-01-18', 'until the next season starts');
select is(private.set_ruler(pg_temp.u(1), 'warden', 'Anna', '2027-01-20 12:00 UTC') -> 'ruler' ->> 'hero', 'warden',
  'A new season allows a new hero');

-- ---------------------------------------------------------------------------
-- The abilities
-- ---------------------------------------------------------------------------

select is(private.hero_bonus(pg_temp.u(9), 'strip_m'), 0::numeric, 'No hero, no ability');
select pg_temp.pick(pg_temp.u(9), 'wayfinder');
select is(private.hero_bonus(pg_temp.u(9), 'strip_m'), 5::numeric, 'The Wayfinder walks a 5 m wider strip on each side');
delete from public.player_rulers where user_id = pg_temp.u(9);

-- Treasurer: the Keep's gold tax.
select private.ensure_economy(pg_temp.u(2));
select pg_temp.pick(pg_temp.u(2), 'treasurer');
select is((private.settle_keep_tax(pg_temp.u(2), pg_temp.t()) ->> 'gold')::numeric,
  round((private.economy_rules() -> 'buildings' -> 'keep' -> 'levels' -> 0 -> 'effects' ->> 'goldTaxPerDay')::numeric * 1.15),
  'The Treasurer''s Keep pays 15% more gold');

-- Warden: surge defense.
select private.ensure_economy(pg_temp.u(3));
select pg_temp.troops(pg_temp.u(3), 100);
select is((private.surge_numbers(pg_temp.u(3), '2026-12-07') ->> 'defense')::numeric, 100::numeric, '100 Pikemen defend with 100');
select pg_temp.pick(pg_temp.u(3), 'warden');
select is((private.surge_numbers(pg_temp.u(3), '2026-12-07') ->> 'defense')::numeric, 110::numeric, 'and with 110 under the Warden');

-- Builder: less wood and stone.
select private.ensure_economy(pg_temp.u(4));
select pg_temp.pick(pg_temp.u(4), 'builder');
select is(private.build(pg_temp.u(4), 'walls', 1, pg_temp.r(40), pg_temp.t()) -> 'cost',
  private.economy_rules() -> 'buildings' -> 'walls' -> 'levels' -> 0 -> 'cost'
    || jsonb_build_object(
      'wood', round((private.economy_rules() -> 'buildings' -> 'walls' -> 'levels' -> 0 -> 'cost' ->> 'wood')::numeric * 0.9),
      'stone', round((private.economy_rules() -> 'buildings' -> 'walls' -> 'levels' -> 0 -> 'cost' ->> 'stone')::numeric * 0.9)),
  'The Builder''s Walls cost 10% less wood and stone, the same gold');
select is((select stone from public.economy_ledger where user_id = pg_temp.u(4) and reason = 'build'),
  -round((private.economy_rules() -> 'buildings' -> 'walls' -> 'levels' -> 0 -> 'cost' ->> 'stone')::numeric * 0.9),
  'and that''s what is paid');

-- Pathfinder: more detour offers.
select private.ensure_economy(pg_temp.u(5));
select is(private.detour_offers_per_day(pg_temp.u(5)), (select offers_without_watchtower from private.detour_rules()),
  'Detour offers a day without a hero');
select pg_temp.pick(pg_temp.u(5), 'pathfinder');
select is(private.detour_offers_per_day(pg_temp.u(5)), (select offers_without_watchtower from private.detour_rules()) + 2,
  'and 2 more for the Pathfinder');

-- Warlord: raids hit harder.
select pg_temp.home(pg_temp.u(6), 0, 0);
select pg_temp.spot(601, 800, 0);
select private.ensure_camps(pg_temp.u(6), pg_temp.t());
select pg_temp.troops(pg_temp.u(6), 40);
select pg_temp.pick(pg_temp.u(6), 'warlord');
select private.send_army(pg_temp.u(6), (select id from public.mist_camps where user_id = pg_temp.u(6)), '{"pikeman": 40}', pg_temp.r(60), pg_temp.t());
select private.settle_marches(pg_temp.u(6), pg_temp.t(20));
select is((select (result ->> 'attack')::numeric from public.marches where user_id = pg_temp.u(6)), 88::numeric,
  'The Warlord''s 40 Pikemen strike with 88, not 80');
select is((private.army_json(pg_temp.u(6), pg_temp.t()) -> 'rules' ->> 'leadRadiusM')::numeric, 200::numeric,
  'and lead the charge from 200 m');

-- Rider: faster marches.
select pg_temp.home(pg_temp.u(7), 0, 10000);
select pg_temp.spot(701, 800, 10000);
select private.ensure_camps(pg_temp.u(7), pg_temp.t());
select pg_temp.troops(pg_temp.u(7), 5);
select pg_temp.pick(pg_temp.u(7), 'rider');
select private.send_army(pg_temp.u(7), (select id from public.mist_camps where user_id = pg_temp.u(7)), '{"pikeman": 5}', pg_temp.r(70), pg_temp.t());
select ok((select arrive_at - departed_at from public.marches where user_id = pg_temp.u(7)) between interval '9 minutes' and interval '9 minutes 30 seconds',
  'The Rider''s army marches 800 m in about 9 minutes, not 12');

-- Seer: further sight into the Mist, and scouts never lost.
select pg_temp.home(pg_temp.u(8), 0, 20000);
select pg_temp.spot(801, 400, 20000);
select pg_temp.spot(802, 0, 20950);
select private.ensure_camps(pg_temp.u(8), pg_temp.t());
insert into public.player_buildings (user_id, building, level) values (pg_temp.u(8), 'watchtower', 4);
select is(jsonb_array_length(private.army_json(pg_temp.u(8), pg_temp.t()) -> 'camps'), 1,
  'A Watchtower at level 4 sees 500 m into the Mist: the warband 950 m out is hidden');
select pg_temp.pick(pg_temp.u(8), 'seer');
select is(jsonb_array_length(private.army_json(pg_temp.u(8), pg_temp.t()) -> 'camps'), 2,
  'The Seer sees 500 m further and finds it');
select private.send_scout(pg_temp.u(8), 'N', pg_temp.r(n), pg_temp.t())
from (select i as n from generate_series(800, 1300) i
      where private.unit_hash(pg_temp.r(i)::text || ':lost') < (select lost_chance from private.scout_settings())
      order by i limit 1) x;
select private.settle_scouts(pg_temp.u(8), pg_temp.t(120));
select is((select (result ->> 'lost')::boolean from public.scout_missions where user_id = pg_temp.u(8)), false,
  'A scout who would be lost comes back for the Seer');

-- ---------------------------------------------------------------------------
-- The public API (e10)
-- ---------------------------------------------------------------------------

select pg_temp.act_as(pg_temp.u(10));
select ok(public.get_ruler() is null, 'No Ruler before the pick');
select is(pg_temp.outcome(public.set_ruler('seer', 'Mira')), 'ok', 'set_ruler picks a hero and names the Ruler');
select is(public.get_economy() -> 'ruler' ->> 'title', 'Seer', 'get_economy shows the Ruler');
select set_config('role', 'postgres', true);

select * from finish();
rollback;
