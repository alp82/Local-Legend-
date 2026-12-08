-- pgTAP tests for what the late buildings do (supabase/migrations/*_building_powers.sql):
-- the Trading Post's tickets and trades, the Mage Guild's spells, the Order of
-- the Dawn's beacons, land a Ward or a beacon protects from the surge, Scry on
-- the map, and the Cartographers' Guild's wider walking strip.
-- Run with: npx supabase test db
begin;

select plan(45);

-- b1: trading. b2: spells. b3: Lure. b4: beacons. b5: Ward in the surge.
-- b6: Scry on the map. b7: the Cartographers' Guild.
insert into auth.users (id, aud, role, is_anonymous, created_at)
select ('bb000000-0000-0000-0000-00000000000' || n)::uuid, 'authenticated', 'authenticated', true, '2026-01-01 12:00 UTC'
from generate_series(1, 7) n;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function pg_temp.u(n int)
returns uuid
language sql
immutable
as $$
  select ('bb000000-0000-0000-0000-00000000000' || n)::uuid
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

-- The zoom 19 route tile of a point.
create function pg_temp.route_tile(n float8, e float8)
returns bigint
language sql
immutable
as $$
  select private.tile_of(extensions.st_transform(pg_temp.geom(n, e), 3857), 19)
$$;

create function pg_temp.today(who uuid)
returns date
language sql
stable
as $$
  select private.game_day(now(), private.player_time_zone(who))
$$;

-- A building at a level, as private.build leaves it.
create function pg_temp.built(who uuid, building text, level int)
returns void
language sql
as $$
  insert into public.player_buildings (user_id, building, level) values (who, building, level)
  on conflict (user_id, building) do update set level = excluded.level;
$$;

create function pg_temp.wallet(who uuid)
returns numeric[]
language sql
stable
as $$
  select array[gold, wood, stone, crystal, gems, trade_tickets] from public.player_economy where user_id = who
$$;

create function pg_temp.sites_as(who uuid, w float8, s float8, e float8, n float8)
returns table (id text, kind text, subtype text, name text, lng float8, lat float8, visibility text)
language plpgsql
as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
  return query select * from public.get_sites(w, s, e, n);
  perform set_config('role', 'postgres', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Trading (b1)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(1));
select is(pg_temp.outcome(private.trade(pg_temp.u(1), 'buy_crystal', gen_random_uuid(), now())), 'needs_building',
  'Trading needs a Trading Post');
select throws_ok($$select private.trade(pg_temp.u(1), 'buy_dragon', gen_random_uuid(), now())$$, '22023', null,
  'An unknown trade is refused');

select pg_temp.built(pg_temp.u(1), 'tradingPost', 1);
select is(private.settle_trade_tickets(pg_temp.u(1), now()), 2, 'A level 1 Trading Post gives 2 free tickets a week');
select is(private.settle_trade_tickets(pg_temp.u(1), now()), 0, 'once a week');
select is((select tickets from public.economy_ledger where user_id = pg_temp.u(1) and reason = 'tickets'), 2::numeric,
  'The tickets are in the ledger');

update public.player_economy set gold = 5000, wood = 0, stone = 0, crystal = 0, gems = 0 where user_id = pg_temp.u(1);
select private.trade(pg_temp.u(1), 'buy_crystal', 'bb100000-0000-0000-0000-000000000001', now());
select is(pg_temp.wallet(pg_temp.u(1)), array[3800, 0, 0, 3, 0, 1]::numeric[],
  'Buying crystal: 3 crystal for 1,200 gold and a ticket');
select is((private.trade(pg_temp.u(1), 'buy_crystal', 'bb100000-0000-0000-0000-000000000001', now()) ->> 'duplicate')::boolean,
  true, 'The same request again is the same trade');
select is(pg_temp.wallet(pg_temp.u(1)), array[3800, 0, 0, 3, 0, 1]::numeric[], 'and takes nothing more');
select is((select tickets from public.economy_ledger
           where user_id = pg_temp.u(1) and reason = 'trade' and ref = 'bb100000-0000-0000-0000-000000000001'),
  -1::numeric, 'The trade''s ledger row uses the ticket');

select is(pg_temp.outcome(private.trade(pg_temp.u(1), 'buy_crystal', gen_random_uuid(), now())), 'ok', 'A second crystal buy');
update public.player_economy set trade_tickets = 5 where user_id = pg_temp.u(1);
select is(private.trade(pg_temp.u(1), 'buy_crystal', gen_random_uuid(), now()) - 'kind',
  '{"ok": false, "reason": "weekly_limit", "left": 0}'::jsonb, 'Six crystal a week is the limit');
select is(private.trade(pg_temp.u(1), 'sell_wood', gen_random_uuid(), now()) -> 'missing', '{"wood": 20}'::jsonb,
  'Selling wood needs 20 wood');

update public.player_economy set wood = 20, stone = 0 where user_id = pg_temp.u(1);
select is(private.trade(pg_temp.u(1), 'swap_wood', gen_random_uuid(), now()) -> 'get', '{"stone": 16}'::jsonb,
  'Swapping 20 wood gives 16 stone at level 1');
select is((select array[wood, stone] from public.player_economy where user_id = pg_temp.u(1)), array[0, 16]::numeric[],
  'and moves them');

update public.player_economy set trade_tickets = 0, gems = 1 where user_id = pg_temp.u(1);
select is(pg_temp.outcome(private.trade(pg_temp.u(1), 'sell_gem', gen_random_uuid(), now())), 'no_tickets',
  'No ticket, no trade');
select is((private.powers_json(pg_temp.u(1), now()) -> 'crystalBoughtThisWeek')::int, 6, 'The powers count crystal bought this week');

-- ---------------------------------------------------------------------------
-- Spells (b2)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(2));
select is(private.cast_spell(pg_temp.u(2), 'rally', gen_random_uuid(), now()) - 'spell',
  '{"ok": false, "reason": "needs_building", "required": 4}'::jsonb, 'Rally needs a level 4 Mage Guild');
select pg_temp.built(pg_temp.u(2), 'mageGuild', 5);
update public.player_economy set gold = 0, wood = 0, stone = 0, crystal = 20, gems = 1 where user_id = pg_temp.u(2);

select throws_ok($$select private.cast_spell(pg_temp.u(2), 'scry', gen_random_uuid(), now())$$, '22023', null,
  'Scry needs a point');
select is(pg_temp.outcome(private.cast_spell(pg_temp.u(2), 'scry', gen_random_uuid(), now(), 50.057, 19.935)), 'ok',
  'Scry is cast on a point');
select is((select array[radius_m, round(extract(epoch from until - cast_at) / 86400)] from public.spell_casts
           where user_id = pg_temp.u(2) and spell = 'scry'), array[500, 7]::float8[],
  'It shows a 500 m patch for 7 days');
select is((select crystal from public.player_economy where user_id = pg_temp.u(2)), 19::numeric, 'for 1 crystal');

select is(pg_temp.outcome(private.cast_spell(pg_temp.u(2), 'ward', gen_random_uuid(), now(), 50.057, 19.935)), 'ok',
  'Ward is cast on a point');
select is(private.cast_spell(pg_temp.u(2), 'ward', gen_random_uuid(), now(), 50.057, 19.935) -> 'missing', '{"gems": 1}'::jsonb,
  'A second Ward needs another gem');

select is(pg_temp.outcome(private.cast_spell(pg_temp.u(2), 'rally', gen_random_uuid(), now())), 'ok', 'Rally is cast');
select is(pg_temp.outcome(private.cast_spell(pg_temp.u(2), 'rally', gen_random_uuid(), now())), 'already_ready',
  'once, until an army sets out');
insert into public.marches (user_id, request_id, kind, target, cells, units, attack, departed_at, arrive_at, return_at)
values (pg_temp.u(2), gen_random_uuid(), 'reclaim', pg_temp.geom(0, 0), array[1::bigint], '{"pikeman": 10}', 100,
  now(), now() + interval '1 hour', now() + interval '2 hours');
select is((select attack from public.marches where user_id = pg_temp.u(2)), 125::numeric,
  'The next army marches with 25% more Attack');
update public.marches set returned_at = now() where user_id = pg_temp.u(2);
insert into public.marches (user_id, request_id, kind, target, cells, units, attack, departed_at, arrive_at, return_at)
values (pg_temp.u(2), gen_random_uuid(), 'reclaim', pg_temp.geom(0, 0), array[1::bigint], '{"pikeman": 10}', 100,
  now(), now() + interval '1 hour', now() + interval '2 hours');
select is((select attack from public.marches where user_id = pg_temp.u(2) and returned_at is null), 100::numeric,
  'and only that one');

select is(pg_temp.outcome(private.cast_spell(pg_temp.u(2), 'farSight', gen_random_uuid(), now())), 'ok', 'Far Sight is cast');
select ok(not exists (select 1 from public.detour_days where user_id = pg_temp.u(2) and game_day > pg_temp.today(pg_temp.u(2))),
  'and today''s detour offers stay today''s');
select is(pg_temp.outcome(private.cast_spell(pg_temp.u(2), 'farSight', gen_random_uuid(), now())), 'once_a_day',
  'Far Sight is once a day');

-- ---------------------------------------------------------------------------
-- Lure (b3)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(3));
select pg_temp.built(pg_temp.u(3), 'mageGuild', 1);
update public.player_economy set crystal = 10 where user_id = pg_temp.u(3);
insert into public.detour_offers (user_id, game_day, slot, spot_id, spot_kind, name, geom, anchor, band,
  off_route_m, added_m, added_min, reward_kind, reward, xp, valid_from, valid_until, created_at)
select pg_temp.u(3), d, 1, 1, 'park', 'Test park', pg_temp.geom(0, 400), pg_temp.geom(0, 0), 'short',
  400, 1000, 13, 'crystal', '{"crystal": 3}', 75,
  private.game_day_start(d, private.player_time_zone(pg_temp.u(3))),
  private.game_day_start(d + 1, private.player_time_zone(pg_temp.u(3))), now()
from (select pg_temp.today(pg_temp.u(3)) as d) x;

select is(pg_temp.outcome(private.cast_spell(pg_temp.u(3), 'lure', gen_random_uuid(), now(), null, null, -1)), 'no_offer',
  'Lure needs one of the player''s offers');
select is((private.cast_spell(pg_temp.u(3), 'lure', gen_random_uuid(), now(), null, null,
           (select id from public.detour_offers where user_id = pg_temp.u(3))) ->> 'offRouteM')::numeric,
  100::numeric, 'Lure pulls an offer 300 m closer');
select ok((select abs(extensions.st_distance(geom::extensions.geography, anchor::extensions.geography) - 100) < 2
           from public.detour_offers where user_id = pg_temp.u(3)), 'along the line from the route');
select is(pg_temp.outcome(private.cast_spell(pg_temp.u(3), 'lure', gen_random_uuid(), now(), null, null,
           (select id from public.detour_offers where user_id = pg_temp.u(3)))), 'once_a_day', 'Lure is once a day');

-- ---------------------------------------------------------------------------
-- Beacons (b4)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(4));
select is(pg_temp.outcome(private.place_beacon(pg_temp.u(4), 50.057, 19.935, gen_random_uuid(), now())), 'needs_building',
  'Beacons need the Order of the Dawn');
select pg_temp.built(pg_temp.u(4), 'orderOfTheDawn', 1);
select is(pg_temp.outcome(private.place_beacon(pg_temp.u(4), 50.057, 19.935, gen_random_uuid(), now())), 'not_visited',
  'A beacon goes only where the player walked this week');
insert into public.route_tiles (user_id, tile, game_day) values (pg_temp.u(4), pg_temp.route_tile(0, 300), pg_temp.today(pg_temp.u(4)));
select is(pg_temp.outcome(private.place_beacon(pg_temp.u(4), 50.057, 19.935, 'bb400000-0000-0000-0000-000000000001', now())), 'ok',
  'A walk 300 m away is within the beacon''s 400 m');
select is((private.place_beacon(pg_temp.u(4), 50.057, 19.935, 'bb400000-0000-0000-0000-000000000001', now()) ->> 'duplicate')::boolean,
  true, 'The same request again is the same beacon');
select is(pg_temp.outcome(private.place_beacon(pg_temp.u(4), 50.057, 19.935, gen_random_uuid(), now())), 'all_placed',
  'A level 1 Order has one beacon');

-- Home far away first, then land at the beacon.
insert into public.claimed_cells (user_id, cell, first_claimed_at) values
  (pg_temp.u(4), pg_temp.cell(-5000, 0), now() - interval '20 days'),
  (pg_temp.u(4), pg_temp.cell(0, 0), now() - interval '10 days'),
  (pg_temp.u(4), pg_temp.cell(3000, 0), now() - interval '10 days');
select is(
  (select array_agg(l.kind order by l.kind)
   from private.surge_land(pg_temp.u(4), private.game_week(pg_temp.today(pg_temp.u(4))), now() + interval '1 day') l
   where l.cell in (pg_temp.cell(0, 0), pg_temp.cell(3000, 0))),
  array['frontier', 'protected'], 'Land inside a beacon visited this week is protected from the surge; land outside isn''t');

-- ---------------------------------------------------------------------------
-- A Ward in the surge (b5)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(5));
insert into public.claimed_cells (user_id, cell, first_claimed_at) values
  (pg_temp.u(5), pg_temp.cell(-5000, 0), '2026-11-01 10:00 UTC'),
  (pg_temp.u(5), pg_temp.cell(0, 0), '2026-11-02 10:00 UTC'),
  (pg_temp.u(5), pg_temp.cell(900, 0), '2026-11-02 10:00 UTC'),
  (pg_temp.u(5), pg_temp.cell(3000, 0), '2026-11-02 10:00 UTC');
insert into public.spell_casts (user_id, request_id, spell, game_day, geom, radius_m, until, result, cast_at)
values (pg_temp.u(5), gen_random_uuid(), 'ward', '2026-11-25', pg_temp.geom(0, 0), 1000,
  '2026-12-02 10:00 UTC', '{}', '2026-11-25 10:00 UTC');
select is(
  (select array_agg(l.kind order by l.cell = pg_temp.cell(3000, 0), l.kind)
   from private.surge_land(pg_temp.u(5), '2026-11-23', '2026-11-30 04:00 UTC') l
   where l.cell <> pg_temp.cell(-5000, 0)),
  array['protected', 'protected', 'frontier'], 'Land within 1 km of a Ward is protected while it lasts');
select is(
  (select count(*) from private.surge_land(pg_temp.u(5), '2026-12-07', '2026-12-14 04:00 UTC') l where l.kind = 'protected'),
  0::bigint, 'but not after');

-- ---------------------------------------------------------------------------
-- Scry on the map (b6)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(6));
insert into public.sites (id, kind, subtype, name, geom, cell, area) values
  ('osm:node/bb6', 'place', 'park', 'Hidden Park', pg_temp.geom(20000, 0), pg_temp.cell(20000, 0), 1);
select is((select count(*) from pg_temp.sites_as(pg_temp.u(6), 19.9, 50.2, 20.0, 50.3)), 0::bigint,
  'A site under the Mist doesn''t show');
insert into public.spell_casts (user_id, request_id, spell, game_day, geom, radius_m, until, result, cast_at)
values (pg_temp.u(6), gen_random_uuid(), 'scry', current_date, pg_temp.geom(20200, 0), 500,
  now() + interval '7 days', '{}', now());
select is((select array[s.name, s.visibility] from pg_temp.sites_as(pg_temp.u(6), 19.9, 50.2, 20.0, 50.3) s),
  array['Hidden Park', 'silhouette'], 'Inside a Scry patch it shows, with its name');

-- ---------------------------------------------------------------------------
-- The Cartographers' Guild (b7)
-- ---------------------------------------------------------------------------

select private.ensure_economy(pg_temp.u(7));
select pg_temp.built(pg_temp.u(7), 'cartographersGuild', 3);
select is(private.hero_bonus(pg_temp.u(7), 'strip_m'), 15::numeric,
  'A level 3 Cartographers'' Guild widens the walking strip from 30 m to 45 m');

select * from finish();
rollback;
