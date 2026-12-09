-- pgTAP tests for get_ruler_stats: the daily income (Keep tax plus the mines on the player's
-- land), all-time km walked, the land ever held, and chests found.
-- Run with: npx supabase test db
begin;

select plan(9);

insert into auth.users (id, aud, role, is_anonymous)
values ('e9100000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', true);

create function pg_temp.u()
returns uuid
language sql
immutable
as $$
  select 'e9100000-0000-0000-0000-000000000001'::uuid
$$;

-- The zoom 21 cell at a point n meters north and e meters east of a spot in Kraków.
create function pg_temp.base(n float8, e float8)
returns bigint
language sql
immutable
as $$
  select private.tile_of(extensions.st_transform(extensions.st_setsrid(extensions.st_makepoint(
    19.935 + e / (111320.0 * cos(radians(50.057))), 50.057 + n / 111320.0), 4326), 3857), 21)
$$;

create function pg_temp.geom(n float8, e float8)
returns extensions.geometry
language sql
immutable
as $$
  select extensions.st_setsrid(extensions.st_makepoint(19.935 + e / (111320.0 * cos(radians(50.057))), 50.057 + n / 111320.0), 4326)
$$;

select private.ensure_economy(pg_temp.u());

-- Nothing yet: only the Keep's tax.
select is((private.ruler_stats(pg_temp.u()) -> 'incomePerDay' ->> 'gold')::numeric,
  round((private.economy_rules() -> 'buildings' -> 'keep' -> 'levels' -> (private.keep_level(pg_temp.u()) - 1) -> 'effects' ->> 'goldTaxPerDay')::numeric
    * (1 + private.hero_bonus(pg_temp.u(), 'tax'))),
  'Without mines, the gold a day is the Keep tax');
select is(private.ruler_stats(pg_temp.u()) - 'incomePerDay',
  '{"totalKm": 0, "discoveredM2": 0, "chestsFound": 0}'::jsonb, 'A new player has walked nothing yet');

-- A Quarry and a Sawmill on the player's land, and a Gold Mine still in the Mist.
insert into public.sites (id, kind, subtype, name, geom, cell, area) values
  ('mine:quarry:9:a', 'mine', 'quarry', null, pg_temp.geom(0, 0), pg_temp.base(0, 0), 1),
  ('mine:sawmill:9:b', 'mine', 'sawmill', null, pg_temp.geom(0, 400), pg_temp.base(0, 400), 1),
  ('mine:gold_mine:9:c', 'mine', 'gold_mine', null, pg_temp.geom(0, 800), pg_temp.base(0, 800), 1);
insert into public.claimed_cells (user_id, cell, first_claimed_at) values
  (pg_temp.u(), pg_temp.base(0, 0), now()),
  (pg_temp.u(), pg_temp.base(0, 400), now());

select is((private.ruler_stats(pg_temp.u()) -> 'incomePerDay' ->> 'stone')::numeric,
  (private.mine_output('quarry', 1) ->> 'perDay')::numeric, 'The Quarry adds its stone a day');
select is((private.ruler_stats(pg_temp.u()) -> 'incomePerDay' ->> 'wood')::numeric,
  (private.mine_output('sawmill', 1) ->> 'perDay')::numeric, 'the Sawmill its wood');
select is((private.ruler_stats(pg_temp.u()) -> 'incomePerDay' ->> 'crystal')::numeric, 0::numeric,
  'and crystal comes only from walking');

-- Two walks, 1.5 km and 2.25 km.
insert into public.walk_sessions (user_id, session_id, distance_on_foot_m, new_cells) values
  (pg_temp.u(), 'walk-1', 1500, 1),
  (pg_temp.u(), 'walk-2', 2250, 1);
select is((private.ruler_stats(pg_temp.u()) ->> 'totalKm')::numeric, 3.75, 'Every walk counts toward the km walked');

-- A surge took one more cell back into the Mist; the land ever held counts it, once each.
insert into public.surge_lost_cells (user_id, week, cell, first_claimed_at) values
  (pg_temp.u(), '2026-12-07', pg_temp.base(0, 800), now()),
  (pg_temp.u(), '2026-11-30', pg_temp.base(0, 0), now());
select ok((private.ruler_stats(pg_temp.u()) ->> 'discoveredM2')::numeric between 3 * 0.95 * (select (private.cell_size_3857() * cos(radians(50.057))) ^ 2)
    and 3 * 1.05 * (select (private.cell_size_3857() * cos(radians(50.057))) ^ 2),
  'The land ever held is three cells: two held now and one lost, each counted once');

-- One chest collected, one still waiting.
insert into public.detour_offers (user_id, game_day, slot, spot_id, spot_kind, name, geom, anchor, band,
  off_route_m, added_m, added_min, reward_kind, reward, xp, valid_from, valid_until, created_at, collected_at)
values
  (pg_temp.u(), '2026-12-08', 1, 1, 'park', 'A', pg_temp.geom(0, 400), pg_temp.geom(0, 0), 'short',
    400, 1000, 13, 'common', '{"gold": 50}', 75, now(), now() + interval '1 day', now(), now()),
  (pg_temp.u(), '2026-12-08', 2, 2, 'park', 'B', pg_temp.geom(0, 500), pg_temp.geom(0, 0), 'short',
    500, 1100, 14, 'common', '{"gold": 50}', 75, now(), now() + interval '1 day', now(), null);
select is((private.ruler_stats(pg_temp.u()) ->> 'chestsFound')::int, 1, 'Only collected chests count as found');

select throws_ok('select public.get_ruler_stats()', '42501', 'Not signed in', 'Signed-in players only');

select * from finish();
rollback;
