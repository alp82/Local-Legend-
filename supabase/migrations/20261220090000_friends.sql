-- Friends, step 1 of docs/friends.md: invite codes and two-way friendships.
--
-- Every player has one standing invite code (public.friend_invites), made the
-- first time they ask for it (get_invite). Someone who has the code looks up
-- whose it is (peek_invite) and accepts it (accept_invite), and the two
-- players are friends: one row in public.friendships, the smaller user id
-- first. A friendship always goes both ways, and either player ends it for
-- both (remove_friend). Resetting a code (reset_invite) stops old links from
-- working and keeps the friends already made.
--
-- Players can't read these tables. Everything goes through the functions
-- below, so nobody can list another player's friends or look up their code.
-- Accepting is safe to retry: accepting a code of someone who is already a
-- friend returns the friendship with duplicate: true.
--
-- The daily kingdom snapshots friends see on their maps come in step 2.

set lock_timeout = '3s';

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

-- Most friends a player can have, to keep the map and its data small.
create function private.friends_max()
returns int
language sql
immutable
set search_path = ''
as $$
  select 50
$$;

-- Invite code characters: no 0/O, 1/I/L, so a code read aloud or typed from a
-- message can't be mistaken. 31 characters, 8 to a code: 8.5 × 10^11 codes.
create function private.invite_alphabet()
returns text
language sql
immutable
set search_path = ''
as $$
  select 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.friend_invites (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique check (code ~ '^[A-HJKMNP-Z2-9]{8}$'),
  created_at timestamptz not null default now()
);

comment on table public.friend_invites is
  'Each player''s standing invite code (docs/friends.md). Written only by get_invite and reset_invite; not readable by players.';

create table public.friendships (
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);

create index friendships_user_b_idx on public.friendships (user_b);

comment on table public.friendships is
  'Two-way friendships, one row per pair with the smaller user id in user_a (docs/friends.md). Written only by accept_invite and remove_friend; not readable by players.';

revoke all on table public.friend_invites from anon, authenticated;
revoke all on table public.friendships from anon, authenticated;
alter table public.friend_invites enable row level security;
alter table public.friendships enable row level security;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- A new random code. Rejection sampling keeps every character equally likely.
create function private.new_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := private.invite_alphabet();
  v_n constant int := char_length(private.invite_alphabet());
  v_code text := '';
  v_byte int;
begin
  while char_length(v_code) < 8 loop
    v_byte := get_byte(extensions.gen_random_bytes(1), 0);
    if v_byte < 256 - 256 % v_n then
      v_code := v_code || substr(v_alphabet, v_byte % v_n + 1, 1);
    end if;
  end loop;
  return v_code;
end;
$$;

-- Gives a player a code and returns their code. Without p_replace, a player who
-- already has one keeps it (two get_invite calls at once agree on one code).
create function private.set_invite_code(p_user uuid, p_replace boolean)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_code text;
begin
  loop
    v_code := private.new_invite_code();
    begin
      if p_replace then
        insert into public.friend_invites (user_id, code) values (p_user, v_code)
        on conflict (user_id) do update set code = excluded.code, created_at = now();
      else
        insert into public.friend_invites (user_id, code) values (p_user, v_code)
        on conflict (user_id) do nothing;
      end if;
      exit;
    exception when unique_violation then
      null; -- Another player has this code: draw again.
    end;
  end loop;
  return (select i.code from public.friend_invites i where i.user_id = p_user);
end;
$$;

-- A code as typed: case, spaces and dashes don't matter.
create function private.normalize_invite_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'))
$$;

-- A player's Ruler name, or null without one.
create function private.ruler_name(p_user uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(btrim(s.display_name), '') from public.player_state s where s.user_id = p_user
$$;

create function private.friend_count(p_user uuid)
returns int
language sql
stable
set search_path = ''
as $$
  select count(*)::int from public.friendships f where f.user_a = p_user or f.user_b = p_user
$$;

-- When two players became friends, or null if they aren't.
create function private.friends_since(p_one uuid, p_two uuid)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select f.created_at from public.friendships f
  where f.user_a = least(p_one, p_two) and f.user_b = greatest(p_one, p_two)
$$;

create function private.friend_entry(p_friend uuid, p_since timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', p_friend, 'name', private.ruler_name(p_friend), 'since', p_since)
$$;

-- Serializes friend changes for both players, so two accepts at once can't
-- take either past private.friends_max(). Locks in id order: no deadlocks.
create function private.lock_friend_pair(p_one uuid, p_two uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('friends:' || least(p_one, p_two)::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('friends:' || greatest(p_one, p_two)::text, 0));
end;
$$;

-- ---------------------------------------------------------------------------
-- Invites
-- ---------------------------------------------------------------------------

create function public.get_invite()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  return jsonb_build_object('code', private.set_invite_code(v_user, false));
end;
$$;

comment on function public.get_invite() is
  'The caller''s invite code, made the first time: {code}.';

create function public.reset_invite()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  return jsonb_build_object('code', private.set_invite_code(v_user, true));
end;
$$;

comment on function public.reset_invite() is
  'Gives the caller a new invite code; the old one stops working, friends stay: {code}.';

create function public.peek_invite(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_owner uuid;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select i.user_id into v_owner from public.friend_invites i
  where i.code = private.normalize_invite_code(p_code);
  if v_owner is null then
    return jsonb_build_object('found', false);
  end if;
  return jsonb_build_object(
    'found', true,
    'name', private.ruler_name(v_owner),
    'own', v_owner = v_user,
    'alreadyFriends', private.friends_since(v_user, v_owner) is not null);
end;
$$;

comment on function public.peek_invite(text) is
  'Whose invite a code is, for the screen a shared link opens: {found: false} or {found: true, name, own, alreadyFriends}. Case, spaces and dashes in the code don''t matter.';

create function public.accept_invite(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_owner uuid;
  v_since timestamptz;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select i.user_id into v_owner from public.friend_invites i
  where i.code = private.normalize_invite_code(p_code);
  if v_owner is null then
    return jsonb_build_object('ok', false, 'reason', 'unknown_code');
  end if;
  if v_owner = v_user then
    return jsonb_build_object('ok', false, 'reason', 'own_code');
  end if;

  perform private.lock_friend_pair(v_user, v_owner);

  v_since := private.friends_since(v_user, v_owner);
  if v_since is not null then
    return jsonb_build_object('ok', true, 'duplicate', true, 'friend', private.friend_entry(v_owner, v_since));
  end if;
  if private.friend_count(v_user) >= private.friends_max() then
    return jsonb_build_object('ok', false, 'reason', 'too_many_friends', 'max', private.friends_max());
  end if;
  if private.friend_count(v_owner) >= private.friends_max() then
    return jsonb_build_object('ok', false, 'reason', 'inviter_full', 'max', private.friends_max());
  end if;

  insert into public.friendships (user_a, user_b)
  values (least(v_user, v_owner), greatest(v_user, v_owner))
  returning created_at into v_since;

  return jsonb_build_object('ok', true, 'duplicate', false, 'friend', private.friend_entry(v_owner, v_since));
end;
$$;

comment on function public.accept_invite(text) is
  'Makes the caller and the code''s owner friends: {ok: true, duplicate, friend: {id, name, since}} or {ok: false, reason: unknown_code | own_code | too_many_friends | inviter_full}. Already friends returns duplicate: true.';

-- ---------------------------------------------------------------------------
-- Friends
-- ---------------------------------------------------------------------------

create function public.get_friends()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'friends', coalesce((
      select jsonb_agg(private.friend_entry(x.friend, x.created_at) order by x.created_at, x.friend)
      from (
        select case when f.user_a = v_user then f.user_b else f.user_a end as friend, f.created_at
        from public.friendships f
        where f.user_a = v_user or f.user_b = v_user
      ) x
    ), '[]'::jsonb),
    'max', private.friends_max());
end;
$$;

comment on function public.get_friends() is
  'The caller''s friends, oldest friendship first (the order friends'' map colors follow): {friends: [{id, name, since}], max}.';

create function public.remove_friend(p_friend uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_removed boolean;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_friend is null then
    return jsonb_build_object('ok', true, 'removed', false);
  end if;

  perform private.lock_friend_pair(v_user, p_friend);
  delete from public.friendships f
  where f.user_a = least(v_user, p_friend) and f.user_b = greatest(v_user, p_friend);
  v_removed := found;

  return jsonb_build_object('ok', true, 'removed', v_removed);
end;
$$;

comment on function public.remove_friend(uuid) is
  'Ends a friendship for both players: {ok: true, removed}. removed is false when they weren''t friends.';

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.get_invite() from public, anon;
revoke all on function public.reset_invite() from public, anon;
revoke all on function public.peek_invite(text) from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
revoke all on function public.get_friends() from public, anon;
revoke all on function public.remove_friend(uuid) from public, anon;
grant execute on function public.get_invite() to authenticated;
grant execute on function public.reset_invite() to authenticated;
grant execute on function public.peek_invite(text) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.get_friends() to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
