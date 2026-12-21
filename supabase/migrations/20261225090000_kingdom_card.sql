-- The kingdom card, step 6 of docs/friends.md: the picture that goes with a
-- friend invite. The Edge Function kingdom-card draws it from what
-- get_kingdom_card returns and keeps it in the bucket below.
--
-- The card shows what a friend would see (today's kingdom_snapshots row) and
-- the player's invite code. Only the player can ask for it; whom they send it
-- to is up to them.

set lock_timeout = '3s';

-- Private, and without policies: only the Edge Function (service_role) reads
-- and writes it, as <player>/<fingerprint of what's on the card>.png. The app
-- gets a link to its own player's card that stops working after an hour.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kingdom-cards', 'kingdom-cards', false, 2097152, array['image/png'])
on conflict (id) do nothing;

create function public.get_kingdom_card()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_code text;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  v_code := private.set_invite_code(v_user, false);

  -- The daily job only takes the pictures of players who have a friend, and
  -- an invite is often sent before the first one.
  if private.shares_kingdom(v_user) then
    perform private.refresh_snapshot(v_user, now());
  end if;

  return jsonb_build_object(
    'code', v_code,
    'name', private.ruler_name(v_user),
    'kingdom', (
      select jsonb_build_object(
        'hero', s.hero,
        'rulerLevel', s.ruler_level,
        'keepLevel', s.keep_level,
        'areaM2', s.area_m2,
        'castle', s.castle,
        'outline', s.outline)
      from public.kingdom_snapshots s
      where s.user_id = v_user and private.shares_kingdom(v_user)));
end;
$$;

comment on function public.get_kingdom_card() is
  'What the caller''s kingdom card shows (docs/friends.md): {code, name, kingdom}, with kingdom null while they hide it. Takes today''s picture if there is none yet.';

revoke all on function public.get_kingdom_card() from public, anon;
grant execute on function public.get_kingdom_card() to authenticated;
