-- pgTAP tests for the balance pass (docs/balance.md): the founding day's
-- three constructions, the second builder at Ruler level 15, the Keep's draw
-- on the surge, lairs compounding with the Keep, the founding week's safe
-- raiders, detour rewards by length, and the weekly distance goals.
-- Run with: npx supabase test db
begin;

select plan(25);

-- Every lair hides a trap here unless the founding week rules it out.
create or replace function private.lair_settings(out scenarios jsonb, out intel jsonb)
language sql
immutable
set search_path = ''
as $$
  select
    '[{"id": "ordinary", "weight": 1,          "defense": 1,   "loot": 1,   "xp": 1},
      {"id": "hoard",    "weight": 0,          "defense": 1.2, "loot": 2.5, "xp": 1},
      {"id": "sleeping", "weight": 0,          "defense": 0.5, "loot": 1,   "xp": 1},
      {"id": "empty",    "weight": 0,          "defense": 0.3, "loot": 0,   "xp": 0.5},
      {"id": "warhost",  "weight": 0,          "defense": 2.5, "loot": 1.5, "xp": 2},
      {"id": "trap",     "weight": 1000000000, "defense": 0.8, "loot": 0,   "xp": 0, "trapLoss": 0.5}]'::jsonb,
    '[4, 3, 3, 2, 2, 1, 1, 1]'::jsonb
$$;

-- b1: the founding day. b2: the second builder and the Keep's draw. b3: lairs
-- and the founding week. b4: weekly goals.
insert into auth.users (id, aud, role, is_anonymous, created_at)
values
  ('ba000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', true, now()),
  ('ba000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', true, '2026-01-01 12:00 UTC'),
  ('ba000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', true, now()),
  ('ba000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', true, '2026-01-01 12:00 UTC');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function pg_temp.u(n int)
returns uuid
language sql
immutable
as $$
  select ('ba000000-0000-0000-0000-00000000000' || n)::uuid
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

create function pg_temp.spot(id bigint, kind text, name text, n float8, e float8)
returns void
language sql
as $$
  insert into public.detour_spots (id, area, kind, subtype, name, geom) values (id, 1, kind, null, name, pg_temp.geom(n, e));
$$;

-- ---------------------------------------------------------------------------
-- The founding day (b1)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(1));
select is(
  (select jsonb_build_object('foundingDay', k -> 'foundingDay', 'buildsPerDay', k -> 'buildsPerDay')
   from (select private.kingdom_json(pg_temp.u(1), now()) as k) x),
  '{"foundingDay": true, "buildsPerDay": 3}'::jsonb,
  'On the day a player signs up, the kingdom allows 3 constructions');
select is(pg_temp.outcome(private.build(pg_temp.u(1), 'walls', 1, gen_random_uuid(), now())), 'ok',
  'Founding day: the Walls');
select is(pg_temp.outcome(private.build(pg_temp.u(1), 'barracks', 1, gen_random_uuid(), now())), 'ok',
  'a Barracks');
select is(pg_temp.outcome(private.build(pg_temp.u(1), 'treasury', 1, gen_random_uuid(), now())), 'ok',
  'and a Treasury, all paid from the starting resources');
-- Ruler level 4, so Keep level 2 passes its gates and meets the daily limit.
select private.credit(pg_temp.u(1), 'walk', 'test', 0, 0, 0, 0, 0, 600);
select is(pg_temp.outcome(private.build(pg_temp.u(1), 'keep', 2, gen_random_uuid(), now())), 'daily_limit',
  'A fourth construction waits for the next day');
select is(
  (select jsonb_build_object('foundingDay', k -> 'foundingDay', 'buildsPerDay', k -> 'buildsPerDay', 'buildsToday', k -> 'buildsToday')
   from (select private.kingdom_json(pg_temp.u(1), now() + interval '1 day') as k) x),
  '{"foundingDay": false, "buildsPerDay": 1, "buildsToday": 0}'::jsonb,
  'The next day allows one construction again');

-- ---------------------------------------------------------------------------
-- The second builder and the Keep's draw (b2)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(2));
update public.player_economy set ruler_xp = 10824 where user_id = pg_temp.u(2);
select is(private.builds_per_day(pg_temp.u(2), '2026-12-09'), 1, 'Ruler level 14 builds once a day');
update public.player_economy set ruler_xp = 10825 where user_id = pg_temp.u(2);
select is(private.builds_per_day(pg_temp.u(2), '2026-12-09'), 2, 'Ruler level 15 brings the second builder');
select is(pg_temp.outcome(private.build(pg_temp.u(2), 'walls', 1, gen_random_uuid(), '2026-12-09 12:00 UTC')), 'ok',
  'b2 builds the Walls');
select is(pg_temp.outcome(private.build(pg_temp.u(2), 'barracks', 1, gen_random_uuid(), '2026-12-09 13:00 UTC')), 'ok',
  'and a Barracks the same day');
select is(pg_temp.outcome(private.build(pg_temp.u(2), 'treasury', 1, gen_random_uuid(), '2026-12-09 14:00 UTC')), 'daily_limit',
  'but not a third');

select is((private.surge_settings()).keep_draw, array[400, 620, 960, 1490, 2310, 3580, 5550, 8600, 13330, 20660]::numeric[],
  'The Keep draws 400 at level 1, about 1.55 times more each level');
insert into public.player_buildings (user_id, building, level) values (pg_temp.u(2), 'keep', 3)
on conflict (user_id, building) do update set level = excluded.level;
select is((private.surge_numbers(pg_temp.u(2), '2026-12-07') ->> 'keepDraw')::numeric, 960::numeric,
  'A Keep at level 3 adds 960 to the surge');

-- ---------------------------------------------------------------------------
-- Lairs and the founding week (b3)
-- ---------------------------------------------------------------------------

select pg_temp.home(pg_temp.u(3), 0, 0);
select pg_temp.spot(3101, 'place', 'Old Mill', 800, 0);
select pg_temp.spot(3102, 'place', 'Rondo', 0, 1000);
select pg_temp.spot(3103, 'park', 'Big Park', -1800, 0);
insert into public.player_buildings (user_id, building, level) values (pg_temp.u(3), 'keep', 3)
on conflict (user_id, building) do update set level = excluded.level;
select private.ensure_camps(pg_temp.u(3), now() + make_interval(days => d)) from generate_series(0, 7) d;

select is(
  (select array_agg(base_defense order by tier) from public.mist_camps
   where user_id = pg_temp.u(3) and day = private.signup_day(pg_temp.u(3))),
  array[46, 219, 638]::numeric[],
  'Lair Defense compounds with the Keep: 25, 120 and 350 times 1.35 squared at Keep level 3');
select is(
  (select base_loot from public.mist_camps
   where user_id = pg_temp.u(3) and tier = 3 and day = private.signup_day(pg_temp.u(3))),
  '{"gold": 720, "wood": 12, "stone": 12, "crystal": 2, "gems": 1, "xp": 80}'::jsonb,
  'Gold, wood and stone grow 1.2 times a Keep level; crystal, gems and XP stay');
select is(
  (select array_agg(scenario order by day) from public.mist_camps where user_id = pg_temp.u(3) and tier = 1),
  array['ordinary', 'ordinary', 'ordinary', 'ordinary', 'ordinary', 'ordinary', 'ordinary', 'trap'],
  'In the founding week the raiders never hide a trap; from the eighth day they can');
select is(
  (select scenario from public.mist_camps
   where user_id = pg_temp.u(3) and tier = 2 and day = private.signup_day(pg_temp.u(3))),
  'trap', 'A warband can, even in the founding week');

-- ---------------------------------------------------------------------------
-- Detour rewards by length
-- ---------------------------------------------------------------------------

select is(
  (select jsonb_object_agg(b, private.detour_reward('common', b)) from unnest(array['short', 'long', 'expedition']) b),
  '{"short": {"gold": 300, "wood": 4, "stone": 4}, "long": {"gold": 600, "wood": 8, "stone": 8},
    "expedition": {"gold": 1500, "wood": 20, "stone": 20}}'::jsonb,
  'A short detour pays half the sheet''s reward, a long one all of it, an expedition 2.5 times');
select is(
  jsonb_build_array(private.detour_reward('crystal', 'short'), private.detour_reward('crystal', 'expedition'),
    private.detour_reward('gem', 'short'), private.detour_reward('gem', 'long'), private.detour_reward('gem', 'expedition')),
  '[{"crystal": 2}, {"crystal": 8}, {"gems": 1}, {"gems": 1}, {"gems": 2}]'::jsonb,
  'Crystal scales too; a gem offer pays 1 gem, 2 on an expedition');

-- ---------------------------------------------------------------------------
-- Weekly distance goals (b4, UTC)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(4));
insert into public.economy_days (user_id, game_day, usual_km, new_ground_km) values
  (pg_temp.u(4), '2026-11-24', 15, 0),  -- two weeks back
  (pg_temp.u(4), '2026-12-05', 8, 4),   -- last week: 12 km
  (pg_temp.u(4), '2026-12-07', 6, 0),
  (pg_temp.u(4), '2026-12-08', 0, 5);   -- this week: 11 km
select private.settle_keep_tax(pg_temp.u(4), '2026-12-09 12:00 UTC');
select is(
  (select array_agg(ref order by ref) from public.economy_ledger where user_id = pg_temp.u(4) and reason = 'goal'),
  array['2026-11-30:10', '2026-12-07:10'],
  'Settling pays the 10 km goal this week, and last week''s for a late upload, but no older week''s');
select is((select sum(xp) from public.economy_ledger where user_id = pg_temp.u(4) and reason = 'goal'), 200::numeric,
  '100 XP each');
select is(private.settle_weekly_goals(pg_temp.u(4), '2026-12-09 13:00 UTC'), 0, 'Each goal pays once');
insert into public.economy_days (user_id, game_day, usual_km) values (pg_temp.u(4), '2026-12-09', 30);
select is(private.settle_weekly_goals(pg_temp.u(4), '2026-12-09 18:00 UTC'), 2, '41 km reaches the 20 and 40 km goals');
select is(private.economy_json(pg_temp.u(4), '2026-12-09 18:00 UTC') -> 'week',
  '{"start": "2026-12-07", "km": 41, "goals": [{"km": 10, "xp": 100, "done": true}, {"km": 20, "xp": 100, "done": true},
    {"km": 40, "xp": 150, "done": true}]}'::jsonb,
  'The economy shows the week''s km and its goals');
select is((select ruler_xp from public.player_economy where user_id = pg_temp.u(4)), 450::numeric,
  'The goals'' XP goes to the Ruler: 100 + 100 + 100 + 150');

select * from finish();
rollback;
