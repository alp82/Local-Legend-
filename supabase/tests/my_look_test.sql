-- pgTAP tests for "My look" (docs/my-look.md): saving a look, what's refused,
-- and who sees it.
-- Run with: npx supabase test db
begin;

select plan(19);

insert into auth.users (id, aud, role, is_anonymous)
select ('fb000000-0000-0000-0000-00000000000' || i)::uuid, 'authenticated', 'authenticated', true
from generate_series(1, 3) as i;

create function pg_temp.as_player(i int) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', 'fb000000-0000-0000-0000-00000000000' || i, 'role', 'authenticated')::text, true);
end;
$$;
create temp table codes (code text);
grant all on codes to authenticated;

select table_privs_are('public', 'player_looks', 'authenticated', array[]::text[], 'players can''t read looks directly');
select table_privs_are('public', 'player_looks', 'anon', array[]::text[], 'nor can signed-out users');
select ok((select relrowsecurity from pg_class where oid = 'public.player_looks'::regclass), 'and row level security is on');
select ok(not has_function_privilege('anon', 'public.set_look(text, text, text)', 'execute'), 'signed-out users can''t save a look');
select ok(not has_function_privilege('anon', 'public.get_look()', 'execute'), 'or read one');

select pg_temp.as_player(1);
select ok(public.get_look() is null, 'There''s no look before the first pick');
select is(public.set_look('teal', 'sneaker', 'fire'), '{"color": "teal", "emblem": "sneaker", "trail": "fire"}'::jsonb, 'A look is saved');
select is(public.set_look('rose', 'lion', 'fire') ->> 'emblem', 'lion', 'with an emblem from the paintings');
select is(public.set_look('rose', 'moon', 'fire') ->> 'emblem', 'moon', 'or one that only older apps still show');
select is(public.set_look('rose', 'sneaker', 'fire') ->> 'color', 'rose', 'and changed');
select is(public.get_look(), '{"color": "rose", "emblem": "sneaker", "trail": "fire"}'::jsonb, 'and kept');
select throws_ok($$ select public.set_look('plaid', 'sneaker', 'fire') $$, '22023', null, 'A color that doesn''t exist is refused');
select throws_ok($$ select public.set_look('rose', 'fire', 'sneaker') $$, '22023', null, 'and an emblem or a trail');
select throws_ok($$ select public.set_look('rose', null, 'fire') $$, '22023', null, 'and a missing one');
select is(public.get_look() ->> 'color', 'rose', 'which changes nothing');

insert into codes select public.get_invite() ->> 'code';
select pg_temp.as_player(2);
select public.accept_invite((select code from codes));
select is(public.get_friends() -> 'friends' -> 0 -> 'look', '{"color": "rose", "emblem": "sneaker"}'::jsonb, 'A friend sees the color and the emblem');
select pg_temp.as_player(1);
select is(public.get_friends() -> 'friends' -> 0 -> 'look', 'null'::jsonb, 'Someone who hasn''t picked has none');
select public.set_share_kingdom(false);
select pg_temp.as_player(2);
select is(public.get_friends() -> 'friends' -> 0 -> 'look', 'null'::jsonb, 'A hidden kingdom hides its look');
select ok(public.get_look() is null, 'and nobody gets another''s look as their own');

select * from finish();
rollback;
