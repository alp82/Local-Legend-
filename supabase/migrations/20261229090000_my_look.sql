-- "My look" (docs/my-look.md): each player's kingdom color, the emblem on their
-- banner, and the line their walks draw. Looks only: nothing in the game reads
-- them. Friends see the color and the emblem while the kingdom is shared.

set lock_timeout = '3s';

create table public.player_looks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  color text not null,
  emblem text not null,
  trail text not null,
  updated_at timestamptz not null default now()
);

comment on table public.player_looks is
  'How each player''s kingdom looks. No row until they pick something. Written only by set_look, read through get_look and get_friends.';

revoke all on table public.player_looks from anon, authenticated;
alter table public.player_looks enable row level security;

-- What there is to pick. The app's lists are in mobile/src/lib/look.ts.
create function private.look_choices(
  out colors text[],
  out emblems text[],
  out trails text[]
)
language sql
immutable
set search_path = ''
as $$
  select
    array['gold', 'teal', 'coral', 'sky', 'green', 'rose', 'orange', 'lilac', 'silver'],
    array['crown', 'sneaker', 'sword', 'tower', 'star', 'pine', 'mountain', 'moon'],
    array['amber', 'steps', 'fire', 'frost', 'magic', 'road']
$$;

revoke all on function private.look_choices() from public, anon, authenticated;

-- Saves the caller's look. Errors: 42501 when not signed in, 22023 for a
-- choice that doesn't exist.
create function public.set_look(p_color text, p_emblem text, p_trail text)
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
  if not coalesce((
    select p_color = any (c.colors) and p_emblem = any (c.emblems) and p_trail = any (c.trails)
    from private.look_choices() c), false) then
    raise exception 'Unknown look' using errcode = '22023';
  end if;
  insert into public.player_looks (user_id, color, emblem, trail)
  values (v_user, p_color, p_emblem, p_trail)
  on conflict (user_id) do update
  set color = excluded.color, emblem = excluded.emblem, trail = excluded.trail, updated_at = now();
  return jsonb_build_object('color', p_color, 'emblem', p_emblem, 'trail', p_trail);
end;
$$;

comment on function public.set_look(text, text, text) is
  'Saves the caller''s look: {color, emblem, trail}.';

create function public.get_look()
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
  return (
    select jsonb_build_object('color', l.color, 'emblem', l.emblem, 'trail', l.trail)
    from public.player_looks l where l.user_id = v_user);
end;
$$;

comment on function public.get_look() is
  'The caller''s look {color, emblem, trail}, or null before they pick one.';

revoke all on function public.set_look(text, text, text) from public, anon;
revoke all on function public.get_look() from public, anon;
grant execute on function public.set_look(text, text, text) to authenticated;
grant execute on function public.get_look() to authenticated;

-- As in 20261224090000_friend_kingdoms.sql, with each friend's look. It's
-- theirs as it is now, not part of the day's picture.
create or replace function public.get_friends()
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
      select jsonb_agg(
        private.friend_entry(x.friend, x.created_at) || jsonb_build_object(
          'color', x.place % (select r.colors from private.friend_map_rules() r),
          'hidden', not x.shares,
          'look', case when x.shares then (
            select jsonb_build_object('color', l.color, 'emblem', l.emblem)
            from public.player_looks l where l.user_id = x.friend) end,
          'kingdom', case when x.shares and s.user_id is not null then jsonb_build_object(
            'day', s.game_day, 'hero', s.hero, 'rulerLevel', s.ruler_level, 'keepLevel', s.keep_level,
            'areaM2', s.area_m2, 'castle', s.castle, 'outline', s.outline) end)
        order by x.place)
      from (
        select p.friend, p.created_at, private.shares_kingdom(p.friend) as shares,
          (row_number() over (order by p.created_at, p.friend) - 1)::int as place
        from (
          select case when f.user_a = v_user then f.user_b else f.user_a end as friend, f.created_at
          from public.friendships f
          where f.user_a = v_user or f.user_b = v_user
        ) p
      ) x
      left join public.kingdom_snapshots s on s.user_id = x.friend
    ), '[]'::jsonb),
    'max', private.friends_max(),
    'shareKingdom', private.shares_kingdom(v_user));
end;
$$;

comment on function public.get_friends() is
  'The caller''s friends, oldest friendship first: {friends: [{id, name, since, color, hidden, look, kingdom}], max, shareKingdom}. look is {color, emblem}, or null when they haven''t picked one or hide their kingdom. kingdom is the day''s picture {day, hero, rulerLevel, keepLevel, areaM2, castle, outline}, or null when it''s hidden or not taken yet.';
