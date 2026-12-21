-- pgTAP tests for captured mines producing every day: from the day after the
-- capture, once a day, missed days up to keep_tax_max_days, stopping when the
-- land is lost, and paid with the Keep tax.
-- Run with: npx supabase test db
begin;

select plan(11);

insert into auth.users (id, aud, role, is_anonymous)
values ('e9000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', true);

create function pg_temp.u()
returns uuid
language sql
immutable
as $$
  select 'e9000000-0000-0000-0000-000000000001'::uuid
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

select private.ensure_economy(pg_temp.u());
update public.player_economy set mines_paid_through = null where user_id = pg_temp.u();

-- A Quarry captured on Dec 15, a Sawmill this morning (Dec 20), and a Gold Mine still in the Mist.
insert into public.sites (id, kind, subtype, name, geom, cell, area) values
  ('mine:quarry:7:a', 'mine', 'quarry', null, extensions.st_setsrid(extensions.st_makepoint(19.935, 50.057), 4326), pg_temp.base(0, 0), 1),
  ('mine:sawmill:7:b', 'mine', 'sawmill', null, extensions.st_setsrid(extensions.st_makepoint(19.94, 50.057), 4326), pg_temp.base(0, 400), 1),
  ('mine:gold_mine:7:c', 'mine', 'gold_mine', null, extensions.st_setsrid(extensions.st_makepoint(19.945, 50.057), 4326), pg_temp.base(0, 800), 1);
insert into public.claimed_cells (user_id, cell, first_claimed_at) values
  (pg_temp.u(), pg_temp.base(0, 0), '2026-12-15 10:00+00'),
  (pg_temp.u(), pg_temp.base(0, 400), '2026-12-20 08:00+00');

select is(private.settle_mine_output(pg_temp.u(), '2026-12-20 12:00+00') - 'days',
  '{"mines": 1, "gold": 0, "wood": 0, "stone": 3}'::jsonb,
  'The first time, the mines pay for today: the Quarry its 3 stone, the Sawmill captured today nothing yet');
select is((select stone::int from public.economy_ledger where user_id = pg_temp.u() and reason = 'mine_output' and ref = '2026-12-20'),
  3, 'through the ledger');
select is(private.settle_mine_output(pg_temp.u(), '2026-12-20 20:00+00') ->> 'mines', '0', 'Once a day');

select is(private.settle_mine_output(pg_temp.u(), '2026-12-23 09:00+00') - 'days',
  '{"mines": 2, "gold": 0, "wood": 9, "stone": 9}'::jsonb,
  'Three days later: 3 days of each, the Sawmill from the day after its capture');

select is((private.settle_mine_output(pg_temp.u(), '2027-01-30 09:00+00') ->> 'stone')::numeric,
  (3 * (select p.keep_tax_max_days from private.economy_placeholders() p))::numeric,
  'Missed days are paid up to keep_tax_max_days');

delete from public.claimed_cells where user_id = pg_temp.u() and cell = pg_temp.base(0, 0);
select is(private.settle_mine_output(pg_temp.u(), '2027-01-31 09:00+00') - 'days',
  '{"mines": 1, "gold": 0, "wood": 3, "stone": 0}'::jsonb,
  'A mine whose land is lost stops paying');

select is(private.mine_output('gold_mine'), '{"produces": "gold", "perDay": 150}'::jsonb, 'A Gold Mine makes 150 gold a day');
select ok(position('settle_mine_output' in pg_get_functiondef('private.settle_keep_tax(uuid, timestamptz)'::regprocedure)) > 0,
  'The mines are paid with the Keep tax');
select is((select output_days from private.mine_capture_settings()), 2::numeric, 'Capturing a mine pays 2 days of its output');

-- A mine the map gains later, on land the player walked long ago.
insert into public.sites (id, kind, subtype, name, geom, cell, area) values
  ('mine:quarry:7:d', 'mine', 'quarry', null, extensions.st_setsrid(extensions.st_makepoint(19.95, 50.057), 4326), pg_temp.base(0, 1200), 1);
insert into public.claimed_cells (user_id, cell, first_claimed_at) values (pg_temp.u(), pg_temp.base(0, 1200), '2026-12-16 10:00+00');
select is(private.settle_mine_output(pg_temp.u(), '2027-02-01 09:00+00') - 'days',
  '{"mines": 2, "gold": 0, "wood": 3, "stone": 3}'::jsonb, 'A mine that appears on land already held makes its output from then on');
select is((select count(*)::int from public.economy_ledger where user_id = pg_temp.u() and reason = 'mine' and ref = 'mine:quarry:7:d'), 1,
  'and pays for its capture, once');

select * from finish();
rollback;
