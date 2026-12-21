-- Friends, step 2 of docs/friends.md: what a player's friends see of their kingdom.
--
-- Once a game day, private.take_snapshot stores a picture of each player who
-- has a friend in public.kingdom_snapshots: the outline of their land,
-- blurred, a castle in the middle of their biggest area (never the real home),
-- their hero, levels and land area. get_friends returns the friends with their
-- pictures. A picture is never live: a walk shows up for friends the next day.
--
-- "Hide my kingdom" (set_share_kingdom) keeps the picture from every friend
-- without ending a friendship. Ending one (remove_friend) stops both players
-- from reading each other's at once, because get_friends reads through
-- public.friendships.
--
-- Also fixed here: a friend's name is the one they picked for their Ruler
-- (player_rulers). private.ruler_name read the old player_state.display_name,
-- which the app hasn't set since heroes came.

set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

-- How a picture blurs the land, in meters on the ground: gaps narrower than
-- twice close_m are filled, so the streets walked don't show as lines, then
-- corners are cut to simplify_m. colors is how many the app has for friends.
create function private.friend_map_rules(
  out close_m float8, out simplify_m float8, out colors int, out snapshots_per_run int)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 30::float8, 20::float8, 8, 500
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.friend_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  share_kingdom boolean not null default true,
  updated_at timestamptz not null default now()
);

comment on table public.friend_settings is
  'Whether a player''s friends see their kingdom; no row means they do. Written only by set_share_kingdom; not readable by players.';

create table public.kingdom_snapshots (
  user_id uuid primary key references auth.users (id) on delete cascade,
  game_day date not null,
  outline jsonb not null,
  castle jsonb null,
  area_m2 numeric not null,
  hero text null,
  ruler_level int not null,
  keep_level int not null,
  taken_at timestamptz not null default now()
);

comment on table public.kingdom_snapshots is
  'The picture of a player''s kingdom their friends see, taken once a game day (docs/friends.md). Written only by private.take_snapshot; read only through get_friends.';
comment on column public.kingdom_snapshots.outline is
  'The land, blurred: a GeoJSON FeatureCollection of polygons in WGS84. Empty without land.';
comment on column public.kingdom_snapshots.castle is
  '[lng, lat] of the middle of the biggest area, for the castle. Not the player''s home. Null without land.';

revoke all on table public.friend_settings from anon, authenticated;
revoke all on table public.kingdom_snapshots from anon, authenticated;
alter table public.friend_settings enable row level security;
alter table public.kingdom_snapshots enable row level security;

-- ---------------------------------------------------------------------------
-- The land as polygons, for the player's own map and for the picture
-- ---------------------------------------------------------------------------

-- A player's claimed land as merged polygons in EPSG:3857, one per area.
-- Cells are aligned squares there, so the union is exact. Merging each
-- column's consecutive cells into one rectangle first makes the union several
-- times faster.
create function private.land_polygons(p_user uuid)
returns setof extensions.geometry
language sql
stable
set search_path = ''
as $$
  with ranked as (
    select cell, cell / k.n as x, cell - row_number() over (partition by cell / k.n order by cell) as run
    from public.claimed_cells,
      (select (2 ^ r.cell_zoom)::bigint as n from private.claim_rules() r) k
    where user_id = p_user
  ),
  merged as (
    select extensions.st_union(private.cell_run_envelope(a, b)) as g
    from (select min(cell) as a, max(cell) as b from ranked group by x, run) runs
  )
  select (extensions.st_dump(g)).geom from merged
$$;

-- Ground area of a player's claimed land in m². Mercator scale at latitude L
-- is 1 / cos(L) = cosh(y / R), computed inline because helper calls with set
-- search_path can't be inlined.
create function private.land_area_m2(p_user uuid)
returns float8
language sql
stable
set search_path = ''
as $$
  select coalesce(sum((k.s / cosh((20037508.342789244 - ((c.cell % k.n) + 0.5) * k.s) / 6378137.0)) ^ 2), 0)
  from public.claimed_cells c,
    (select private.cell_size_3857() as s, (2 ^ r.cell_zoom)::bigint as n from private.claim_rules() r) k
  where c.user_id = p_user
$$;

-- As in 20261114190809_territory.sql, with the polygons from land_polygons.
create or replace function public.get_territory()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_features jsonb;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  -- Simplifying with a tiny tolerance drops the collinear vertices along
  -- straight edges.
  select coalesce(jsonb_agg(jsonb_build_object(
    'type', 'Feature',
    'properties', null,
    'geometry', extensions.st_asgeojson(
      extensions.st_transform(extensions.st_simplifypreservetopology(g, 0.05), 4326), 6
    )::jsonb
  )), '[]'::jsonb)
  into v_features
  from private.land_polygons(v_user) g;

  return jsonb_build_object(
    'claimed', jsonb_build_object('type', 'FeatureCollection', 'features', v_features),
    'totalCells', (select count(*) from public.claimed_cells c where c.user_id = v_user),
    'areaM2', round(private.land_area_m2(v_user)::numeric, 1));
end;
$$;

-- ---------------------------------------------------------------------------
-- The picture
-- ---------------------------------------------------------------------------

-- Takes a player's picture as of p_at, over yesterday's.
create function private.take_snapshot(p_user uuid, p_at timestamptz)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_rules record;
  v_land extensions.geometry;
  v_biggest extensions.geometry;
  v_scale float8;
  v_outline jsonb;
  v_castle jsonb;
begin
  select * into v_rules from private.friend_map_rules();
  select extensions.st_collect(g) into v_land from private.land_polygons(p_user) g;

  if v_land is not null then
    -- Mercator meters per meter on the ground, around the land.
    v_scale := cosh(extensions.st_y(extensions.st_centroid(v_land)) / 6378137.0);
    v_land := extensions.st_buffer(
      extensions.st_buffer(v_land, v_rules.close_m * v_scale, 'quad_segs=2'),
      -v_rules.close_m * v_scale, 'quad_segs=2');
    v_land := extensions.st_simplifypreservetopology(v_land, v_rules.simplify_m * v_scale);
  end if;

  -- ST_AsGeoJSON's 5 decimals are about 1 m: plenty for a blurred outline.
  select coalesce(jsonb_agg(jsonb_build_object(
      'type', 'Feature',
      'properties', null,
      'geometry', extensions.st_asgeojson(extensions.st_transform(d.g, 4326), 5)::jsonb)
      order by extensions.st_area(d.g) desc), '[]'::jsonb),
    (array_agg(d.g order by extensions.st_area(d.g) desc))[1]
  into v_outline, v_biggest
  from (select (extensions.st_dump(v_land)).geom as g) d
  where extensions.st_geometrytype(d.g) = 'ST_Polygon' and not extensions.st_isempty(d.g);

  -- The widest spot of the biggest area is always inside it, however bent.
  if v_biggest is not null then
    select extensions.st_asgeojson(extensions.st_transform(c.center, 4326), 5)::jsonb -> 'coordinates'
    into v_castle
    from extensions.st_maximuminscribedcircle(v_biggest) c;
  end if;

  insert into public.kingdom_snapshots as s
    (user_id, game_day, outline, castle, area_m2, hero, ruler_level, keep_level, taken_at)
  values (
    p_user,
    private.game_day(p_at, private.player_time_zone(p_user)),
    jsonb_build_object('type', 'FeatureCollection', 'features', v_outline),
    v_castle,
    round(private.land_area_m2(p_user)::numeric),
    (select r.hero from public.player_rulers r where r.user_id = p_user),
    private.ruler_level(coalesce((select e.ruler_xp from public.player_economy e where e.user_id = p_user), 0)),
    private.keep_level(p_user),
    p_at)
  on conflict (user_id) do update set
    game_day = excluded.game_day, outline = excluded.outline, castle = excluded.castle,
    area_m2 = excluded.area_m2, hero = excluded.hero, ruler_level = excluded.ruler_level,
    keep_level = excluded.keep_level, taken_at = excluded.taken_at;
end;
$$;

-- Takes the picture unless there's one from this game day already. Land that
-- won't draw is a warning, never an error: it must not stop a friendship, or
-- the other players' pictures. Returns whether it took one.
create function private.refresh_snapshot(p_user uuid, p_at timestamptz)
returns boolean
language plpgsql
volatile
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.kingdom_snapshots s
    where s.user_id = p_user
      and s.game_day >= private.game_day(p_at, private.player_time_zone(p_user))) then
    return false;
  end if;
  perform private.take_snapshot(p_user, p_at);
  return true;
exception when others then
  raise warning 'kingdom snapshot for %: %', p_user, sqlerrm;
  return false;
end;
$$;

-- Everyone with a friend and no picture from their current game day, the
-- longest waiting first.
create function private.take_due_snapshots(p_at timestamptz default now())
returns int
language plpgsql
volatile
set search_path = ''
as $$
declare
  u record;
  v_n int := 0;
begin
  for u in
    select f.user_id
    from (
      select user_a as user_id from public.friendships
      union
      select user_b from public.friendships
    ) f
    left join public.kingdom_snapshots s on s.user_id = f.user_id
    where s.user_id is null
      or s.game_day < private.game_day(p_at, private.player_time_zone(f.user_id))
    order by s.taken_at nulls first, f.user_id
    limit (select r.snapshots_per_run from private.friend_map_rules() r)
  loop
    if private.refresh_snapshot(u.user_id, p_at) then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

comment on function private.take_due_snapshots(timestamptz) is
  'Scheduled every 15 minutes: takes the day''s kingdom picture of every player who has a friend (docs/friends.md).';

select cron.schedule('kingdom-snapshots', '*/15 * * * *', $$select private.take_due_snapshots(now())$$);

-- ---------------------------------------------------------------------------
-- Friends
-- ---------------------------------------------------------------------------

-- The name a player picked for their Ruler; before heroes, their display name.
create or replace function private.ruler_name(p_user uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select r.name from public.player_rulers r where r.user_id = p_user),
    (select nullif(btrim(s.display_name), '') from public.player_state s where s.user_id = p_user))
$$;

create function private.shares_kingdom(p_user uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select s.share_kingdom from public.friend_settings s where s.user_id = p_user), true)
$$;

-- As in 20261220090000_friends.sql, and it takes both players' pictures, so
-- the new friend is on the map at once instead of tomorrow.
create or replace function public.accept_invite(p_code text)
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

  perform private.refresh_snapshot(v_user, now());
  perform private.refresh_snapshot(v_owner, now());

  return jsonb_build_object('ok', true, 'duplicate', false, 'friend', private.friend_entry(v_owner, v_since));
end;
$$;

-- The caller's friends, each with the picture of their kingdom. The color is
-- the friend's place in the list, so it stays theirs until an older friend is
-- removed.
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
  'The caller''s friends, oldest friendship first: {friends: [{id, name, since, color, hidden, kingdom}], max, shareKingdom}. kingdom is the day''s picture {day, hero, rulerLevel, keepLevel, areaM2, castle, outline}, or null when it''s hidden or not taken yet.';

create function public.set_share_kingdom(p_on boolean)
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
  if p_on is null then
    raise exception 'on is required' using errcode = '22023';
  end if;
  insert into public.friend_settings (user_id, share_kingdom) values (v_user, p_on)
  on conflict (user_id) do update set share_kingdom = excluded.share_kingdom, updated_at = now();
  return jsonb_build_object('shareKingdom', p_on);
end;
$$;

comment on function public.set_share_kingdom(boolean) is
  'Shows the caller''s kingdom to their friends, or hides it from all of them: {shareKingdom}.';

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.set_share_kingdom(boolean) from public, anon;
grant execute on function public.set_share_kingdom(boolean) to authenticated;
