-- pgTAP tests for capturing a mine: what it pays by kind, once per mine, the
-- walk's claim paying it, and the news saying what it paid.
-- Run with: npx supabase test db
begin;

select plan(9);

insert into auth.users (id, aud, role, is_anonymous)
select ('e8000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 1) as i;

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('e8000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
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

select is(private.mine_capture_reward('quarry'), '{"gold": 0, "wood": 0, "stone": 15, "xp": 30}'::jsonb,
  'A Quarry pays 5 days of its stone, 3 a day, and 30 XP');
select is(private.mine_capture_reward('sawmill') ->> 'wood', '15', 'a Sawmill 15 wood');
select is(private.mine_capture_reward('gold_mine') ->> 'gold', '1000', 'a Gold Mine 1,000 gold');

select private.ensure_economy(pg_temp.u(1));
insert into public.sites (id, kind, subtype, name, geom, cell, area) values
  ('mine:quarry:9:a', 'mine', 'quarry', 'Old Quarry', extensions.st_setsrid(extensions.st_makepoint(19.935, 50.057), 4326), pg_temp.base(0, 0), 1),
  ('mine:sawmill:9:b', 'mine', 'sawmill', null, extensions.st_setsrid(extensions.st_makepoint(19.94, 50.057), 4326), pg_temp.base(0, 400), 1);
insert into public.claimed_cells (user_id, cell, first_claimed_at) values (pg_temp.u(1), pg_temp.base(0, 0), now() - interval '1 hour');

select is(private.pay_mine_captures(pg_temp.u(1), array[pg_temp.base(0, 0), pg_temp.base(0, 400)]), 1,
  'Only the mine on the player''s land is paid');
select is((select array[stone::int, xp::int] from public.economy_ledger where user_id = pg_temp.u(1) and reason = 'mine' and ref = 'mine:quarry:9:a'),
  array[15, 30], 'with its stone and XP, through the ledger');
select is(private.pay_mine_captures(pg_temp.u(1)), 0, 'Once per mine: a second capture pays nothing');

-- Lost to a surge and walked again: still nothing.
delete from public.claimed_cells where user_id = pg_temp.u(1);
insert into public.claimed_cells (user_id, cell, first_claimed_at) values (pg_temp.u(1), pg_temp.base(0, 0), now());
select is(private.pay_mine_captures(pg_temp.u(1)), 0, 'Taking a mine back doesn''t pay again');

select ok(position('pay_mine_captures' in pg_get_functiondef('private.claim_settled(uuid, text, timestamptz, timestamptz, text)'::regprocedure)) > 0,
  'A walk''s claim pays for the mines it captured');

select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(1), 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.get_news() -> 'mines' -> 0 -> 'reward', '{"gold": 0, "wood": 0, "stone": 15, "xp": 30}'::jsonb,
  'The news says what capturing the mine paid');
reset role;

select * from finish();
rollback;
