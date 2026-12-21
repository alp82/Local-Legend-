-- pgTAP tests for the kingdom card (docs/friends.md, step 6): what the picture
-- that goes with an invite is drawn from, and who can get at it.
-- Run with: npx supabase test db
begin;

select plan(19);

insert into auth.users (id, aud, role, is_anonymous)
select ('fb000000-0000-0000-0000-00000000000' || i)::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 3) as i;

create function pg_temp.u(i int) returns uuid language sql immutable as $$
  select ('fb000000-0000-0000-0000-00000000000' || i)::uuid
$$;
create function pg_temp.cell(n float8, e float8) returns bigint language sql immutable as $$
  select private.tile_of(extensions.st_transform(extensions.st_setsrid(extensions.st_makepoint(
    19.935 + e / (111320.0 * cos(radians(50.057))), 50.057 + n / 111320.0), 4326), 3857), 21)
$$;
create function pg_temp.as_player(i int) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(i), 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.as_admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
end;
$$;
create function pg_temp.claim(i int, n0 float8, n1 float8, e0 float8, e1 float8) returns void language sql as $$
  insert into public.claimed_cells (user_id, cell, first_claimed_at)
  select distinct pg_temp.u(i), pg_temp.cell(n, e), now()
  from generate_series(n0::int, n1::int, 8) n, generate_series(e0::int, e1::int, 8) e
  on conflict do nothing
$$;

-- Player 1 has land, a hero and a name, and no friend yet. Player 2 has nothing.
select pg_temp.claim(1, 0, 300, 0, 400);
insert into public.player_rulers (user_id, hero, name) values (pg_temp.u(1), 'warden', 'Ada');

create temp table card (step text, c jsonb);
grant all on card to authenticated;

select pg_temp.as_player(1);
insert into card select 'first', public.get_kingdom_card();
select pg_temp.as_admin();

select is((select c ->> 'name' from card where step = 'first'), 'Ada', 'The card has the Ruler''s name');
select is((select c ->> 'code' from card where step = 'first'),
  (select code from public.friend_invites where user_id = pg_temp.u(1)), 'and the player''s invite code, made on the spot');
select is((select c -> 'kingdom' ->> 'hero' from card where step = 'first'), 'warden', 'and their hero');
select is((select jsonb_array_length(c -> 'kingdom' -> 'outline' -> 'features') from card where step = 'first'), 1,
  'and the shape of their land, though no friend had a picture taken yet');
select ok((select (c -> 'kingdom' ->> 'areaM2')::numeric from card where step = 'first') > 90000, 'and how much land');
select is((select array_agg(k order by k) from card, jsonb_object_keys(c -> 'kingdom') k where step = 'first'),
  array['areaM2', 'castle', 'hero', 'keepLevel', 'outline', 'rulerLevel'],
  'and nothing else about the kingdom');
select is((select c -> 'kingdom' -> 'outline' from card where step = 'first'),
  (select outline from public.kingdom_snapshots where user_id = pg_temp.u(1)), 'The shape is the blurred one friends see');

-- A walk later the same day.
select pg_temp.claim(1, 300, 900, 0, 100);
select pg_temp.as_player(1);
insert into card select 'later', public.get_kingdom_card();
select pg_temp.as_admin();
select is((select c from card where step = 'later'), (select c from card where step = 'first'), 'A walk isn''t on the card the same day');

-- A new code.
select pg_temp.as_player(1);
select public.reset_invite();
insert into card select 'reset', public.get_kingdom_card();
select pg_temp.as_admin();
select isnt((select c ->> 'code' from card where step = 'reset'), (select c ->> 'code' from card where step = 'first'),
  'A new invite code is on the card at once');

-- Hiding the kingdom.
select pg_temp.as_player(1);
select public.set_share_kingdom(false);
insert into card select 'hidden', public.get_kingdom_card();
select public.set_share_kingdom(true);
insert into card select 'shown', public.get_kingdom_card();
select pg_temp.as_admin();
select is((select c -> 'kingdom' from card where step = 'hidden'), 'null'::jsonb, 'A hidden kingdom isn''t on the card');
select is((select c ->> 'name' from card where step = 'hidden'), 'Ada', 'which still says who invites');
select is((select c from card where step = 'shown'), (select c from card where step = 'reset'), 'Showing it again brings it back');

-- A player who has claimed nothing.
select pg_temp.as_player(2);
insert into card select 'new', public.get_kingdom_card();
select pg_temp.as_admin();
select is((select c ->> 'name' from card where step = 'new'), null, 'A player who hasn''t named a Ruler has no name on the card');
select is((select c -> 'kingdom' -> 'castle' from card where step = 'new'), 'null'::jsonb, 'and no castle without land');
select is((select jsonb_array_length(c -> 'kingdom' -> 'outline' -> 'features') from card where step = 'new'), 0, 'and no shape');

-- Who gets in.
select ok(not has_function_privilege('anon', 'public.get_kingdom_card()', 'execute'), 'Nobody signed out can ask for a card');
select is((select public from storage.buckets where id = 'kingdom-cards'), false, 'The stored cards are private');
select is_empty(
  $$select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual, '') || coalesce(with_check, '')) like '%kingdom-cards%'$$,
  'and no player can read or write them directly');

select set_config('request.jwt.claims', '', true);
select throws_ok($$select public.get_kingdom_card()$$, '42501', 'Not signed in', 'Without a player there is no card');

select * from finish();
rollback;
