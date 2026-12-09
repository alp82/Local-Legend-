-- pgTAP tests for Deeds: the catalogue in the rules, every measure counted from
-- what the game records, claiming a tier once (and safely again), and the news
-- of tiers ready to claim.
-- Run with: npx supabase test db
begin;

select plan(27);

insert into auth.users (id, aud, role, is_anonymous)
select ('dee00000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 2) as i;

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('dee00000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

-- A point n meters north and e meters east of a spot in Kraków.
create function pg_temp.geom(n float8, e float8)
returns extensions.geometry
language sql
immutable
as $$
  select extensions.st_setsrid(extensions.st_makepoint(
    19.935 + e / (111320.0 * cos(radians(50.057))), 50.057 + n / 111320.0), 4326)
$$;

create function pg_temp.deeds()
returns jsonb
language sql
stable
as $$
  select private.economy_rules() -> 'deeds' -> 'list'
$$;

-- The catalogue.
select is(jsonb_array_length(pg_temp.deeds()), 12, 'Twelve deeds');
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.deeds()) d
   where (select array_agg(t ->> 'tier' order by o) from jsonb_array_elements(d -> 'tiers') with ordinality x (t, o))
     = array['bronze', 'silver', 'gold']),
  12, 'each in bronze, silver and gold');
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.deeds()) d
   where (d -> 'tiers' -> 0 ->> 'target')::numeric < (d -> 'tiers' -> 1 ->> 'target')::numeric
     and (d -> 'tiers' -> 1 ->> 'target')::numeric < (d -> 'tiers' -> 2 ->> 'target')::numeric),
  12, 'with rising targets');
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.deeds()) d
   where not private.deed_measures(pg_temp.u(2)) ? (d ->> 'counts')),
  0, 'The server computes every measure a deed counts');

-- A new player has walked nothing and holds the starting Keep.
select private.ensure_economy(pg_temp.u(1));
select is(private.deed_measures(pg_temp.u(1)),
  '{"kmWalked": 0, "newGroundKm": 0, "daysInARow": 0, "chestsOpened": 0, "rareChests": 0, "lairsCleared": 0,
    "strongholdsCleared": 0, "buildingLevels": 0, "keepLevel": 1, "unitsRecruited": 0, "minesCaptured": 0,
    "surgesHeld": 0}'::jsonb,
  'A new player starts every deed at nothing, with Keep level 1');

-- The history: walks, chests, lairs, buildings, recruits, a mine and surges.
insert into public.economy_days (user_id, game_day, usual_km, new_ground_km) values
  (pg_temp.u(1), '2026-11-20', 3, 0),
  (pg_temp.u(1), '2026-11-21', 0.5, 1),   -- 1.5 km: a walking day
  (pg_temp.u(1), '2026-11-22', 0, 2),
  (pg_temp.u(1), '2026-11-23', 0.4, 0),   -- under 1 km: ends the run
  (pg_temp.u(1), '2026-11-24', 20, 0),
  (pg_temp.u(1), '2026-11-25', 1, 0);

insert into public.detour_offers (user_id, game_day, slot, spot_id, spot_kind, name, geom, anchor, band,
  off_route_m, added_m, added_min, reward_kind, reward, xp, valid_from, valid_until, created_at, collected_at)
select pg_temp.u(1), '2026-11-20'::date + i, 1, i, 'park', 'Test park', pg_temp.geom(0, 300), pg_temp.geom(0, 0), 'short',
  300, 780, 9, k, '{}'::jsonb, 50, '2026-11-20'::timestamptz + make_interval(days => i),
  '2026-11-21'::timestamptz + make_interval(days => i), '2026-11-20'::timestamptz + make_interval(days => i),
  case when i < 6 then '2026-11-20 12:00'::timestamptz + make_interval(days => i) end
from unnest(array['common', 'common', 'common', 'crystal', 'crystal', 'gem', 'gem']) with ordinality as x (k, i0),
  lateral (select (i0 - 1)::int as i) n;

insert into public.mist_camps (user_id, week, day, tier, kind, geom, distance_m, defense, loot, scenario,
  base_defense, base_loot, defeated_at)
select pg_temp.u(1), '2026-11-16'::date, d::date, t, k, pg_temp.geom(500, 0), 500, 25, '{}'::jsonb, 'ordinary', 25, '{}'::jsonb, won
from (values
  ('2026-11-20', 1, 'raiders', '2026-11-20 10:00'::timestamptz),
  ('2026-11-20', 2, 'warband', '2026-11-20 11:00'::timestamptz),
  ('2026-11-20', 3, 'stronghold', '2026-11-20 12:00'::timestamptz),
  ('2026-11-21', 3, 'stronghold', null)) as c (d, t, k, won);

insert into public.player_buildings (user_id, building, level) values
  (pg_temp.u(1), 'keep', 3), (pg_temp.u(1), 'walls', 2), (pg_temp.u(1), 'barracks', 1);

insert into public.kingdom_actions (user_id, request_id, kind, game_day, unit, count, batches, result) values
  (pg_temp.u(1), gen_random_uuid(), 'recruit', '2026-11-20', 'pikeman', 15, '{}', '{}'),
  (pg_temp.u(1), gen_random_uuid(), 'recruit', '2026-11-27', 'archer', 6, '{}', '{}');

insert into public.economy_ledger (user_id, reason, ref, stone, xp)
values (pg_temp.u(1), 'mine', 'mine:quarry:9:a', 6, 30);

-- Last week's surge was held (so settling finds it done), the one before broke through.
insert into public.surge_results (user_id, week, outcome, due_at, resolved_at, numbers)
select pg_temp.u(1), w, o, private.game_day_start(w + 7, 'UTC'), private.game_day_start(w + 7, 'UTC'), '{}'
from (select private.game_week(private.game_day(now(), 'UTC')) - 7 as lw) x,
  lateral (values (x.lw, 'held'), (x.lw - 7, 'broke_through')) as s (w, o);

select is(private.deed_measures(pg_temp.u(1)),
  '{"kmWalked": 27.9, "newGroundKm": 3, "daysInARow": 3, "chestsOpened": 6, "rareChests": 3, "lairsCleared": 3,
    "strongholdsCleared": 1, "buildingLevels": 5, "keepLevel": 3, "unitsRecruited": 21, "minesCaptured": 1,
    "surgesHeld": 1}'::jsonb,
  'Every measure counts the history: km, the best run of walking days, chests, lairs, building levels, recruits, mines and surges held');

-- As the player.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(1), 'role', 'authenticated')::text, true);
set local role authenticated;

select is(
  (select array_agg(d ->> 'id' order by i) from jsonb_array_elements(public.get_deeds() -> 'deeds') with ordinality l (d, i)
   where d -> 'ready' = '["bronze"]'::jsonb),
  array['longRoad', 'steadfast', 'chestHunter', 'treasureSeeker', 'stormbreaker', 'masterBuilder', 'keepLord',
        'warlord', 'prospector', 'mistwarden'],
  'get_deeds lists the bronze tiers reached, in the rules'' order');
select is(public.get_deeds() -> 'deeds' -> 0, '{"id": "longRoad", "progress": 27.9, "claimed": [], "ready": ["bronze"]}'::jsonb,
  'with each deed''s progress and claims');
select is(
  (select array_agg(d ->> 'id' order by i) from jsonb_array_elements(public.get_deeds() -> 'deeds') with ordinality l (d, i)
   where d -> 'ready' = '[]'::jsonb),
  array['trailblazer', 'lairBreaker'], 'Deeds below their bronze target have nothing ready');

select is(
  (select jsonb_build_object('ok', r -> 'ok', 'duplicate', r -> 'duplicate', 'reward', r -> 'reward', 'xp', r -> 'xp')
   from public.claim_deed('longRoad', 'bronze') r),
  '{"ok": true, "duplicate": false, "reward": {"gold": 300, "wood": 0, "stone": 0, "crystal": 0, "gems": 0}, "xp": 50}'::jsonb,
  'Claiming a reached tier pays its reward and XP');
reset role;
select is(
  (select jsonb_build_object('gold', gold, 'xp', xp, 'details', details) from public.economy_ledger
   where user_id = pg_temp.u(1) and reason = 'deed' and ref = 'longRoad:bronze'),
  '{"gold": 300, "xp": 50, "details": {"deed": "longRoad", "tier": "bronze"}}'::jsonb,
  'through the ledger');
select is((select gold::int from public.player_economy where user_id = pg_temp.u(1)),
  (select (private.economy_rules() -> 'startingResources' ->> 'gold')::int + 300), 'into the treasury');
select is((select count(*)::int from public.deed_claims where user_id = pg_temp.u(1)), 1, 'and records the claim');
set local role authenticated;

select is(
  (select jsonb_build_object('ok', r -> 'ok', 'duplicate', r -> 'duplicate', 'xp', r -> 'xp', 'levelUp', r -> 'levelUp')
   from public.claim_deed('longRoad', 'bronze') r),
  '{"ok": true, "duplicate": true, "xp": 50, "levelUp": false}'::jsonb,
  'Claiming it again returns the first claim');
reset role;
select is((select count(*)::int from public.economy_ledger where user_id = pg_temp.u(1) and reason = 'deed'), 1,
  'and pays nothing more');
select is((select gold::int from public.player_economy where user_id = pg_temp.u(1)),
  (select (private.economy_rules() -> 'startingResources' ->> 'gold')::int + 300), 'the treasury is unchanged');
set local role authenticated;

select is(
  (select jsonb_build_object('ok', r -> 'ok', 'reason', r -> 'reason', 'progress', r -> 'progress', 'target', r -> 'target')
   from public.claim_deed('longRoad', 'silver') r),
  '{"ok": false, "reason": "not_reached", "progress": 27.9, "target": 150}'::jsonb,
  'A tier not reached can''t be claimed');
select throws_ok($$select public.claim_deed('dragonSlayer', 'bronze')$$, '22023', null, 'An unknown deed is an error');
select throws_ok($$select public.claim_deed('longRoad', 'platinum')$$, '22023', null, 'and so is an unknown tier');

select is(public.get_deeds() -> 'deeds' -> 0 -> 'claimed', '["bronze"]'::jsonb, 'get_deeds shows the tier claimed');
select is(public.get_deeds() -> 'deeds' -> 0 -> 'ready', '[]'::jsonb, 'and no longer ready');
select is(
  (select jsonb_build_object('count', jsonb_array_length(n -> 'deeds'), 'first', (n -> 'deeds' -> 0) - 'at')
   from public.get_news() n),
  '{"count": 9, "first": {"id": "steadfast:bronze", "deed": "steadfast", "tier": "bronze"}}'::jsonb,
  'The news lists the tiers still ready to claim');

-- Another player sees none of it.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(2), 'role', 'authenticated')::text, true);
select is((select count(*)::int from public.deed_claims), 0, 'Players read only their own claims');
select is(
  (select count(*)::int from jsonb_array_elements(public.get_deeds() -> 'deeds') d where d -> 'claimed' <> '[]'::jsonb),
  0, 'and their own deeds');
reset role;

select ok(not has_function_privilege('anon', 'public.get_deeds()', 'execute'), 'Anonymous callers can''t list deeds');
select ok(not has_function_privilege('anon', 'public.claim_deed(text, text)', 'execute'), 'or claim one');
select ok(not has_function_privilege('authenticated', 'private.deed_measures(uuid)', 'execute'),
  'and players can''t call the private functions');

select * from finish();
rollback;
