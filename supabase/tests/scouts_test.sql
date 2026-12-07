-- pgTAP tests for Watchtower scouts: hidden camps, sending a scout (and every
-- way it can't be sent), the report (camps found in the wedge only, mines,
-- the find paid once), a scout lost in the Mist, more scouts and range with
-- Watchtower levels, the public API, and privileges.
-- Run with: npx supabase test db
begin;

select plan(29);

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
select ('e3000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 3) as i;

-- e01: a Watchtower at level 1, camps north, east and south of home. e02: no
-- Watchtower. e03: the public API.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('e3000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

create function pg_temp.r(n int)
returns uuid
language sql
immutable
as $$
  select ('f3000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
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

create function pg_temp.spot(id bigint, kind text, name text, n float8, e float8)
returns void
language sql
as $$
  insert into public.detour_spots (id, area, kind, subtype, name, geom) values (id, 1, kind, null, name, pg_temp.geom(n, e));
$$;

create function pg_temp.mine(id text, subtype text, name text, n float8, e float8)
returns void
language sql
as $$
  insert into public.sites (id, kind, subtype, name, geom, cell, area)
  values (id, 'mine', subtype, name, pg_temp.geom(n, e), 0, 1);
$$;

create function pg_temp.tower(who uuid, level int)
returns void
language sql
as $$
  insert into public.player_buildings (user_id, building, level) values (who, 'watchtower', level)
  on conflict (user_id, building) do update set level = excluded.level;
$$;

-- The first request id at or after n whose scout comes back (lost = false) or is lost.
create function pg_temp.req(n int, lost boolean)
returns int
language sql
as $$
  select i from generate_series(n, n + 500) i
  where (private.unit_hash(pg_temp.r(i)::text || ':lost') < (select s.lost_chance from private.scout_settings() s)) = lost
  order by i limit 1
$$;

create function pg_temp.mission(who uuid, req int)
returns public.scout_missions
language sql
as $$
  select * from public.scout_missions where user_id = who and request_id = pg_temp.r(req)
$$;

create function pg_temp.camp_kinds(who uuid, at timestamptz)
returns text[]
language sql
as $$
  select array(select c ->> 'kind' from jsonb_array_elements(private.army_json(who, at) -> 'camps') c)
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

-- Wednesday, December 9, 2026, UTC.
create function pg_temp.t(minutes int default 0)
returns timestamptz
language sql
immutable
as $$
  select '2026-12-09 12:00 UTC'::timestamptz + make_interval(mins => minutes)
$$;

-- ---------------------------------------------------------------------------
-- Hidden camps (e01)
-- ---------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(1), 0, 0);
select pg_temp.spot(101, 'place', 'Old Mill', 800, 0);
select pg_temp.spot(102, 'place', 'Rondo', 0, 950);
select pg_temp.spot(103, 'park', 'Big Park', -1800, 0);
select pg_temp.mine('node/1', 'quarry', 'Eastern Quarry', 0, 950);
select pg_temp.mine('node/2', 'sawmill', 'Western Sawmill', 0, -950);
select private.ensure_camps(pg_temp.u(1), pg_temp.t());

select is(pg_temp.camp_kinds(pg_temp.u(1), pg_temp.t()), array['raiders'],
  'Only the raiders near home show before any scouting');

-- ---------------------------------------------------------------------------
-- Sending (e01, e02)
-- ---------------------------------------------------------------------------

select is(pg_temp.outcome(private.send_scout(pg_temp.u(1), 'E', pg_temp.r(1), pg_temp.t())), 'needs_watchtower',
  'Scouts need a Watchtower');
select pg_temp.tower(pg_temp.u(1), 1);
select is(private.scouts_total(pg_temp.u(1)), 1, 'One scout at Watchtower level 1');
select is(private.scout_range_m(pg_temp.u(1)), 1000::numeric, 'who goes 1 km');
select throws_ok($$select private.send_scout(pg_temp.u(1), 'up', pg_temp.r(2), pg_temp.t())$$, '22023', null,
  'Only the 8 compass directions');

select is(pg_temp.outcome(private.send_scout(pg_temp.u(1), 'E', pg_temp.r(pg_temp.req(10, false)), pg_temp.t())), 'ok',
  'Sends the scout east');
select is((select gold from public.economy_ledger where user_id = pg_temp.u(1) and reason = 'scout' and ref like 'hire:%'), -150::numeric,
  'Hiring costs 150 gold');
select is((pg_temp.mission(pg_temp.u(1), pg_temp.req(10, false))).return_at - pg_temp.t(), interval '20 minutes',
  '1 km and back at 6 km/h takes 20 minutes');
select is((private.send_scout(pg_temp.u(1), 'E', pg_temp.r(pg_temp.req(10, false)), pg_temp.t(1)) ->> 'duplicate'), 'true',
  'A retried request returns the same scout');
select is(pg_temp.outcome(private.send_scout(pg_temp.u(1), 'S', pg_temp.r(3), pg_temp.t(1))), 'no_scouts',
  'The only scout is out');

select private.ensure_economy(pg_temp.u(2));
select is(pg_temp.outcome(private.send_scout(pg_temp.u(2), 'N', pg_temp.r(4), pg_temp.t())), 'needs_watchtower',
  'No Watchtower, no scouts');

-- ---------------------------------------------------------------------------
-- The report (e01)
-- ---------------------------------------------------------------------------

select private.settle_scouts(pg_temp.u(1), pg_temp.t(19));
select ok((pg_temp.mission(pg_temp.u(1), pg_temp.req(10, false))).returned_at is null, 'Not back before 20 minutes');

select private.settle_scouts(pg_temp.u(1), pg_temp.t(21));
select is((select array_agg(c ->> 'kind') from jsonb_array_elements((pg_temp.mission(pg_temp.u(1), pg_temp.req(10, false))).result -> 'camps') c),
  array['warband'], 'The scout found the warband to the east, and nothing north or south');
select is(pg_temp.camp_kinds(pg_temp.u(1), pg_temp.t(21)), array['raiders', 'warband'], 'The warband now shows on the map');
select is((select array_agg(x ->> 'name') from jsonb_array_elements((pg_temp.mission(pg_temp.u(1), pg_temp.req(10, false))).result -> 'mines') x),
  array['Eastern Quarry'], 'The report lists the mine to the east, not the one to the west');
select ok(((pg_temp.mission(pg_temp.u(1), pg_temp.req(10, false))).result -> 'found' ->> 'gold')::numeric between 50 and 200,
  'A find of 50 to 200 gold at level 1');
select is((select gold from public.economy_ledger where user_id = pg_temp.u(1) and reason = 'scout'
           and ref = (pg_temp.mission(pg_temp.u(1), pg_temp.req(10, false))).id::text),
  ((pg_temp.mission(pg_temp.u(1), pg_temp.req(10, false))).result -> 'found' ->> 'gold')::numeric, 'The find is paid');
select private.settle_scouts(pg_temp.u(1), pg_temp.t(40));
select is((select count(*)::int from public.economy_ledger where user_id = pg_temp.u(1) and reason = 'scout' and ref not like 'hire:%'), 1,
  'and paid once');

-- A scout lost in the Mist.
select private.send_scout(pg_temp.u(1), 'S', pg_temp.r(pg_temp.req(600, true)), pg_temp.t(40));
select private.settle_scouts(pg_temp.u(1), pg_temp.t(80));
select is((pg_temp.mission(pg_temp.u(1), pg_temp.req(600, true))).result - 'camps' - 'mines',
  '{"lost": true, "found": null}'::jsonb, 'A lost scout brings no report and no find');
select is(pg_temp.camp_kinds(pg_temp.u(1), pg_temp.t(80)), array['raiders', 'warband'], 'and the stronghold stays hidden');

-- One trip per direction a week.
select is(pg_temp.outcome(private.send_scout(pg_temp.u(1), 'E', pg_temp.r(20), pg_temp.t(81))), 'scouted',
  'East was scouted this week: no second scout that way');
select is(private.send_scout(pg_temp.u(1), 'E', pg_temp.r(21), pg_temp.t(81)) ->> 'until', to_jsonb(pg_temp.t() + interval '7 days') #>> '{}',
  'It opens again 7 days after the first scout left');
select ok(not private.scouted_directions(pg_temp.u(1), pg_temp.t(81)) ? 'S', 'A scout lost in the Mist saw nothing: south is open again');
select is(pg_temp.outcome(private.send_scout(pg_temp.u(1), 'E', pg_temp.r(22), pg_temp.t() + interval '7 days 1 minute')), 'ok',
  'A week later, east can be scouted again');

-- More scouts, further, at higher levels.
select pg_temp.tower(pg_temp.u(1), 3);
select is(private.scouts_total(pg_temp.u(1)), 2, 'Two scouts at Watchtower level 3');
select is(private.scout_range_m(pg_temp.u(1)), 1000::numeric, 'who still go 1 km');

-- ---------------------------------------------------------------------------
-- The public API and privileges (e03)
-- ---------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(3), 0, 50000);
select pg_temp.tower(pg_temp.u(3), 1);
select pg_temp.act_as(pg_temp.u(3));
select is(pg_temp.outcome(public.send_scout('NE', pg_temp.r(900))), 'ok', 'send_scout sends a scout');
select is((public.get_kingdom() -> 'scouts' ->> 'out')::int, 1, 'get_kingdom shows the scout out');
select throws_ok($$insert into public.scout_missions (user_id, request_id, direction, range_m, departed_at, return_at, cost)
  values (auth.uid(), gen_random_uuid(), 'N', 1, now(), now(), '{}')$$, '42501', null, 'Players can''t write scouts');
select set_config('role', 'postgres', true);

select * from finish();
rollback;
