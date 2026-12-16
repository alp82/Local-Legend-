-- pgTAP tests for where a new player starts on the Legend map (set_legend_map_start): grants,
-- input checks, the 3 × 3 tiles queued on screen at once, the start as ground for later
-- requests, moving it at most start_positions times, none for players with land, the usual
-- limits, the switch, and old starts.
-- Run with: npx supabase test db
begin;

select plan(27);

-- e801..e805: players with no land, except e802.
insert into auth.users (id, aud, role, is_anonymous)
select ('e8000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 5) as i;

create function pg_temp.u(i int) returns uuid language sql immutable as $$
  select ('e8000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

-- The zoom 21 claim cell in the middle of z16 tile (x, y).
create function pg_temp.cell(x int, y int) returns bigint language sql immutable as $$
  select (x::bigint * 32 + 16) * 2097152 + (y::bigint * 32 + 16)
$$;

-- set_legend_map_start at the middle of z16 tile (x, y).
create function pg_temp.start(x int, y int) returns jsonb language sql as $$
  select public.set_legend_map_start(
    ((x + 0.5) / 65536.0 * 360 - 180)::float8,
    degrees(atan(sinh(pi() * (1 - 2 * (y + 0.5) / 65536.0))))::float8)
$$;

create function pg_temp.as_player(i int) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(i), 'role', 'authenticated')::text, true);
$$;

create function pg_temp.as_postgres() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;

-- ---------------------------------------------------------------------------
-- Defaults, grants, input checks
-- ---------------------------------------------------------------------------

select is((select start_positions from public.legend_map_config), 3, 'A player may say where they start in 3 places by default');
select is(has_function_privilege('authenticated', 'public.set_legend_map_start(double precision, double precision)', 'execute'), true, 'Players have the grant on set_legend_map_start');
select is(has_function_privilege('anon', 'public.set_legend_map_start(double precision, double precision)', 'execute'), false, 'Anonymous callers have none');

-- Start from a known configuration (the minimum interval off: these calls come quickly).
delete from public.legend_map_tiles;
delete from public.legend_map_requests;
delete from public.legend_map_daily;
delete from public.legend_map_starts;
update public.legend_map_config set enabled = true, version = 1, daily_tiles_per_player = 300, global_daily_tiles = 2000,
  max_queue_depth = 500, max_tiles_per_call = 64, max_visible_tiles = 24, near_player_m = 2000,
  recent_positions = interval '7 days', min_request_interval = interval '0', start_positions = 3;
insert into public.claimed_cells (user_id, cell, first_claimed_at) values (pg_temp.u(2), pg_temp.cell(36000, 22000), now());

select pg_temp.as_player(1);
select throws_ok($$select * from public.legend_map_starts$$, '42501', null, 'Players cannot read the starts');
select throws_ok($$select public.set_legend_map_start(200, 10)$$, '22023', null, 'A position off the map is refused');
select throws_ok($$select public.set_legend_map_start(null, 10)$$, '22023', null, 'A missing position is refused');

-- ---------------------------------------------------------------------------
-- The start
-- ---------------------------------------------------------------------------

select is(public.request_legend_map_tiles('[[16, 36000, 22000]]') ->> 'far', '1', 'A new player has no ground of their own yet');
select is(
  pg_temp.start(36000, 22000) - 'pending' - 'ready',
  '{"ok": true, "enabled": true, "version": 1, "queued": 9, "capped": false, "reason": null, "far": 0}'::jsonb,
  'Saying where they start queues the 3 × 3 tiles around it');
select pg_temp.as_postgres();
select results_eq(
  $$select count(*)::int, min(priority), max(priority), bool_and(requested_by = pg_temp.u(1)), min(x), max(x), min(y), max(y)
    from public.legend_map_tiles$$,
  $$values (9, 0::smallint, 0::smallint, true, 35999, 36001, 21999, 22001)$$,
  'all on screen (priority 0), for the player, around the start');
select is((select tiles from public.legend_map_requests where player = pg_temp.u(1)), 9, 'They count against the player''s daily cap');

select pg_temp.as_player(1);
select is(
  public.request_legend_map_tiles('[[16, 36005, 22000], [16, 36000, 22012]]') - 'pending' - 'ready',
  '{"enabled": true, "version": 1, "queued": 1, "capped": false, "reason": null, "far": 1}'::jsonb,
  'The start is ground: a tile within 2 km of it is queued, one farther is refused');

-- Moving it.
select is(pg_temp.start(36000, 22000) - 'pending' - 'ready',
  '{"ok": true, "enabled": true, "version": 1, "queued": 0, "capped": false, "reason": null, "far": 0}'::jsonb,
  'The same place again is fine and queues nothing new');
select is(pg_temp.start(36100, 22000) ->> 'queued', '9', 'A player may move their start');
select is(pg_temp.start(36200, 22000) ->> 'ok', 'true', '… to start_positions places in all');
select is(pg_temp.start(36300, 22000), '{"ok": false, "reason": "used"}'::jsonb, 'but no more');
select pg_temp.as_postgres();
select results_eq(
  $$select x16, y16, times from public.legend_map_starts where user_id = pg_temp.u(1)$$,
  $$values (36200, 22000, 3)$$,
  'The last start allowed is kept');
select is((select count(*)::int from public.legend_map_tiles where x between 36299 and 36301), 0, 'and nothing was queued at the refused one');
select pg_temp.as_player(1);
select is(public.request_legend_map_tiles('[[16, 36000, 22003]]') ->> 'far', '1', 'An earlier start is no longer ground');

-- ---------------------------------------------------------------------------
-- Who gets one, and the limits
-- ---------------------------------------------------------------------------

select pg_temp.as_player(2);
select is(pg_temp.start(36000, 22000), '{"ok": false, "reason": "land"}'::jsonb, 'A player with land gets no start: their land is their ground');
select pg_temp.as_postgres();
select is((select count(*)::int from public.legend_map_starts where user_id = pg_temp.u(2)), 0, 'and none is kept');

update public.legend_map_config set daily_tiles_per_player = 5;
select pg_temp.as_player(3);
select is(
  pg_temp.start(37000, 22000) - 'pending' - 'ready',
  '{"ok": true, "enabled": true, "version": 1, "queued": 5, "capped": true, "reason": "player", "far": 0}'::jsonb,
  'The usual limits apply (here the per-player cap)');
select pg_temp.as_postgres();
select is(
  (select count(*)::int from public.legend_map_tiles where requested_by = pg_temp.u(3) and abs(x - 37000) + abs(y - 22000) <= 1),
  5, 'and the middle tile and its four neighbours go first');

update public.legend_map_config set enabled = false, daily_tiles_per_player = 300;
select pg_temp.as_player(4);
select is(pg_temp.start(38000, 22000), '{"ok": false, "reason": "off"}'::jsonb, 'With the map switched off nothing is kept');
select pg_temp.as_postgres();
update public.legend_map_config set enabled = true, start_positions = 0;
select pg_temp.as_player(4);
select is(pg_temp.start(38000, 22000), '{"ok": false, "reason": "used"}'::jsonb, 'start_positions 0 turns starts off');

-- An old start isn't ground; saying it again makes it recent.
select pg_temp.as_postgres();
update public.legend_map_config set start_positions = 3;
insert into public.legend_map_starts (user_id, geom, x16, y16, set_at)
values (pg_temp.u(5), extensions.st_setsrid(extensions.st_makepoint(0, 0), 4326), 39000, 22000, now() - interval '8 days');
select pg_temp.as_player(5);
select is(public.request_legend_map_tiles('[[16, 39000, 22000]]') ->> 'far', '1', 'A start older than recent_positions is not ground');
select is(pg_temp.start(39000, 22000) ->> 'queued', '9', 'Saying the same place again makes it recent');
select pg_temp.as_postgres();
select is((select times from public.legend_map_starts where user_id = pg_temp.u(5)), 1, 'and counts no move');

select * from finish();
rollback;
