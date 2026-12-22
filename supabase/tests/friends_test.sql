-- pgTAP tests for friends (docs/friends.md, step 1): invite codes, accepting
-- them, the friends list, removing a friend, the friends limit, and that
-- players reach none of it except through the functions.
-- Run with: npx supabase test db
begin;

select plan(50);

-- Players 1 to 6 play the tests; 10 to 59 are the 50 friends that fill
-- player 5's list.
insert into auth.users (id, aud, role, is_anonymous)
select ('f1e00000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true
from (select generate_series(1, 6) as i union all select generate_series(10, 59)) s;

create function pg_temp.u(i int)
returns uuid
language sql
immutable
as $$
  select ('f1e00000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid
$$;

insert into public.player_state (user_id, display_name, state)
values (pg_temp.u(1), 'Alice', '{}'), (pg_temp.u(2), '  Bob  ', '{}'), (pg_temp.u(3), null, '{}');

-- Structure and privileges.
select has_table('public', 'friend_invites', 'friend_invites table exists');
select has_table('public', 'friendships', 'friendships table exists');
select ok((select relrowsecurity from pg_class where oid = 'public.friend_invites'::regclass),
  'RLS is enabled on friend_invites');
select ok((select relrowsecurity from pg_class where oid = 'public.friendships'::regclass),
  'RLS is enabled on friendships');
select table_privs_are('public', 'friend_invites', 'authenticated', array[]::text[],
  'players can''t read or write invite codes');
select table_privs_are('public', 'friendships', 'authenticated', array[]::text[],
  'players can''t read or write friendships');
select table_privs_are('public', 'friendships', 'anon', array[]::text[],
  'nor can signed-out users');
select ok(not has_function_privilege('anon', 'public.accept_invite(text)', 'execute'),
  'signed-out users can''t accept invites');
select ok(not has_function_privilege('authenticated', 'private.set_invite_code(uuid, boolean)', 'execute'),
  'players can''t call the private functions');
select throws_ok(
  $$ insert into public.friendships (user_a, user_b) values (pg_temp.u(2), pg_temp.u(1)) $$,
  '23514', null,
  'a friendship row keeps the smaller id first');

-- Codes.
select ok(
  (select bool_and(private.new_invite_code() ~ '^[A-HJKMNP-Z2-9]{8}$') from generate_series(1, 300)),
  'new codes are 8 characters from the alphabet');
select is(char_length(private.invite_alphabet()), 31, 'the alphabet has 31 characters');
select is(private.normalize_invite_code(' k7qm-4xrp '), 'K7QM4XRP',
  'typed codes ignore case, spaces and dashes');

-- Scratch tables the players' steps write to.
create temp table codes (who int, code text) on commit drop;
create temp table results (step text, result jsonb) on commit drop;
grant all on codes, results to authenticated;

-- Not signed in.
set local role authenticated;
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
select throws_ok($$ select public.get_invite() $$, '42501', null, 'get_invite needs a player');
select throws_ok($$ select public.accept_invite('AAAAAAAA') $$, '42501', null, 'accept_invite needs a player');

-- Player 1 gets a code, and keeps it.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(1), 'role', 'authenticated')::text, true);
insert into codes values (1, public.get_invite() ->> 'code');
select ok((select code from codes where who = 1) ~ '^[A-HJKMNP-Z2-9]{8}$', 'player 1 gets a code');
select is(public.get_invite() ->> 'code', (select code from codes where who = 1),
  'asking again gives the same code');
select throws_ok($$ select * from public.friend_invites $$, '42501', null,
  'player 1 can''t read the invite table');

-- Player 1 looks at their own code.
select is(public.peek_invite((select code from codes where who = 1)),
  jsonb_build_object('found', true, 'name', 'Alice', 'own', true, 'alreadyFriends', false),
  'peeking at your own code says so');
select is(public.accept_invite((select code from codes where who = 1)),
  '{"ok": false, "reason": "own_code"}'::jsonb,
  'you can''t accept your own code');

-- Player 2 finds and accepts it.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(2), 'role', 'authenticated')::text, true);
select is(public.peek_invite('nope'), '{"found": false}'::jsonb, 'an unknown code isn''t found');
select is(public.accept_invite('ZZZZZZZZ'), '{"ok": false, "reason": "unknown_code"}'::jsonb,
  'an unknown code can''t be accepted');
select is(public.accept_invite(null), '{"ok": false, "reason": "unknown_code"}'::jsonb,
  'nor can no code');
select is(
  public.peek_invite(lower((select code from codes where who = 1))),
  jsonb_build_object('found', true, 'name', 'Alice', 'own', false, 'alreadyFriends', false),
  'player 2 sees whose code it is, typed in lower case');

insert into results values ('accept', public.accept_invite((select code from codes where who = 1)));
select is((select result - 'friend' from results where step = 'accept'),
  '{"ok": true, "duplicate": false}'::jsonb, 'player 2 accepts');
select is((select (result -> 'friend') - 'since' from results where step = 'accept'),
  jsonb_build_object('id', pg_temp.u(1), 'name', 'Alice'), 'and gets player 1 as a friend');

insert into results values ('again', public.accept_invite((select code from codes where who = 1)));
select is((select result - 'friend' from results where step = 'again'),
  '{"ok": true, "duplicate": true}'::jsonb, 'accepting again is a duplicate');
select is((select result -> 'friend' from results where step = 'again'),
  (select result -> 'friend' from results where step = 'accept'), 'with the same friendship');
select is((public.peek_invite((select code from codes where who = 1)) -> 'alreadyFriends'), 'true'::jsonb,
  'peeking now says they''re friends');

-- Both see each other.
select is((public.get_friends() -> 'friends' -> 0) - array['since', 'color', 'hidden', 'look', 'kingdom'],
  jsonb_build_object('id', pg_temp.u(1), 'name', 'Alice'), 'player 2''s list has player 1');
select is((public.get_friends() -> 'max')::int, 50, 'with the limit');

select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(1), 'role', 'authenticated')::text, true);
select is((public.get_friends() -> 'friends' -> 0) - array['since', 'color', 'hidden', 'look', 'kingdom'],
  jsonb_build_object('id', pg_temp.u(2), 'name', 'Bob'), 'player 1''s list has player 2, name trimmed');

-- Player 1 accepting player 2's code changes nothing.
insert into codes values (2, null);
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(2), 'role', 'authenticated')::text, true);
update codes set code = public.get_invite() ->> 'code' where who = 2;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(1), 'role', 'authenticated')::text, true);
select is(public.accept_invite((select code from codes where who = 2)) -> 'duplicate', 'true'::jsonb,
  'the friend''s own code is a duplicate too');

-- Player 3 (a state row without a name) and player 4 (no state row) join player 1.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(3), 'role', 'authenticated')::text, true);
select is(public.accept_invite((select code from codes where who = 1)) ->> 'ok', 'true', 'player 3 joins player 1');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(4), 'role', 'authenticated')::text, true);
select is(public.accept_invite((select code from codes where who = 1)) ->> 'ok', 'true', 'player 4 joins too');

select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(1), 'role', 'authenticated')::text, true);
select is(
  (select jsonb_agg(f -> 'id') from jsonb_array_elements(public.get_friends() -> 'friends') f),
  jsonb_build_array(pg_temp.u(2), pg_temp.u(3), pg_temp.u(4)),
  'player 1''s friends come oldest first, then by id');
select is(
  (select jsonb_agg(f -> 'name') from jsonb_array_elements(public.get_friends() -> 'friends') f),
  '["Bob", null, null]'::jsonb,
  'players without a Ruler name have no name, with or without a state row');

-- Resetting the code.
insert into codes values (10, public.reset_invite() ->> 'code');
select isnt((select code from codes where who = 10), (select code from codes where who = 1),
  'resetting gives a new code');
select is(public.get_invite() ->> 'code', (select code from codes where who = 10), 'which sticks');
select is(jsonb_array_length(public.get_friends() -> 'friends'), 3, 'and friends stay');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(5), 'role', 'authenticated')::text, true);
select is(public.accept_invite((select code from codes where who = 1)) ->> 'reason', 'unknown_code',
  'the old code stops working');

-- Removing a friend ends it for both.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(2), 'role', 'authenticated')::text, true);
select is(public.remove_friend(pg_temp.u(1)), '{"ok": true, "removed": true}'::jsonb, 'player 2 removes player 1');
select is(public.get_friends() -> 'friends', '[]'::jsonb, 'player 2''s list is empty');
select is(public.remove_friend(pg_temp.u(1)), '{"ok": true, "removed": false}'::jsonb,
  'removing again removes nothing');
select is(public.remove_friend(pg_temp.u(5)), '{"ok": true, "removed": false}'::jsonb,
  'nor does removing someone who isn''t a friend');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(1), 'role', 'authenticated')::text, true);
select is(
  (select jsonb_agg(f -> 'id') from jsonb_array_elements(public.get_friends() -> 'friends') f),
  jsonb_build_array(pg_temp.u(3), pg_temp.u(4)),
  'player 2 is gone from player 1''s list too');

-- The limit: player 5 has 50 friends.
reset role;
insert into public.friendships (user_a, user_b)
select pg_temp.u(5), pg_temp.u(i) from generate_series(10, 59) i;
set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(5), 'role', 'authenticated')::text, true);
insert into codes values (5, public.get_invite() ->> 'code');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(6), 'role', 'authenticated')::text, true);
insert into codes values (6, public.get_invite() ->> 'code');
select is(public.accept_invite((select code from codes where who = 5)),
  '{"ok": false, "reason": "inviter_full", "max": 50}'::jsonb, 'a full inviter takes no more friends');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(5), 'role', 'authenticated')::text, true);
select is(public.accept_invite((select code from codes where who = 6)),
  '{"ok": false, "reason": "too_many_friends", "max": 50}'::jsonb, 'nor can a full player accept one');
select is(public.remove_friend(pg_temp.u(10)) ->> 'removed', 'true', 'until they remove a friend');
select is(public.accept_invite((select code from codes where who = 6)) ->> 'ok', 'true', 'and then they can');

select * from finish();
rollback;
