-- First mines: the two mines nearest a new player, shown as glowing "?" marks deep in the Mist
-- at the end of the map reveal (docs/map-reveal.md), so the first walk has somewhere to go.
--
-- A new player has no land, so get_sites shows them nothing and the sites Edge Function loads
-- no areas for them. Here instead:
--
--   1. claim_first_mine_areas (service role) leases the areas (zoom 14 tiles) within reach of
--      the player's position that still need a fetch, like claim_site_areas does near land.
--      The sites Edge Function fetches and ingests them as usual.
--   2. first_mines (the player) picks the nearest mines once every area in reach has loaded,
--      keeps them in public.player_first_mines, and returns them with whether each is captured.
--
-- The pick happens once per player, ever, and only while they have no land: later calls, from
-- anywhere, return the same mines. So the call can't be used to map mines elsewhere. A mine's
-- kind and name stay hidden until the player walks near it, as on the map.

set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

create function private.first_mine_rules(
  out pick_count int,     -- Mines picked.
  out radius_m float8,    -- How far from the player a picked mine may be.
  out max_areas int       -- Areas leased per call, at most.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 2, 1200.0, 4
$$;

comment on function private.first_mine_rules() is 'First mines: how many, how far, and how many areas one call fetches.';

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

create table public.player_first_mines (
  user_id uuid not null references auth.users (id) on delete cascade,
  site_id text not null,
  rank int not null,
  picked_at timestamptz not null default now(),
  primary key (user_id, site_id)
);

comment on table public.player_first_mines is
  'The mines picked for a new player''s "?" marks (first_mines), nearest first. Not a foreign key: an area fetched again may drop a mine, and then it is no longer shown.';

revoke all on table public.player_first_mines from anon, authenticated;
alter table public.player_first_mines enable row level security;
-- No policies: players read their first mines only through first_mines.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Refuses a position that isn't one (22023), as check_bbox does for a box.
create function private.check_position(p_lng float8, p_lat float8)
returns extensions.geometry
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_lng is null or p_lat is null or p_lng < -180 or p_lng > 180 or p_lat < -85 or p_lat > 85 then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  return extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326);
end;
$$;

-- The areas (zoom 14 tiles, as in site_rules) within radius_m of a position, with each one's
-- distance from it in EPSG:3857 units, for nearest first.
create function private.first_mine_areas(p_lng float8, p_lat float8)
returns table (area bigint, d float8)
language sql
stable
set search_path = ''
as $$
  with k as (
    select m.g,
      -- radius_m on the map at this latitude
      r.radius_m * cosh(extensions.st_y(m.g) / 6378137.0) as rr,
      2 * 20037508.342789244 / (2 ^ s.area_zoom) as ts,
      (2 ^ s.area_zoom)::bigint as n,
      s.area_zoom as z
    from private.first_mine_rules() r,
      private.site_rules() s,
      lateral (select extensions.st_transform(private.check_position(p_lng, p_lat), 3857) as g) m
  )
  select t.a, extensions.st_distance(private.tile_envelope(t.a, k.z), k.g)
  from k,
    generate_series(
      greatest(floor((extensions.st_x(k.g) - k.rr + 20037508.342789244) / k.ts), 0)::bigint,
      least(floor((extensions.st_x(k.g) + k.rr + 20037508.342789244) / k.ts), k.n - 1)::bigint) as tx(x),
    generate_series(
      greatest(floor((20037508.342789244 - extensions.st_y(k.g) - k.rr) / k.ts), 0)::bigint,
      least(floor((20037508.342789244 - extensions.st_y(k.g) + k.rr) / k.ts), k.n - 1)::bigint) as ty(y),
    lateral (select tx.x * k.n + ty.y as a) t
  where extensions.st_dwithin(private.tile_envelope(t.a, k.z), k.g, k.rr)
$$;

revoke all on all functions in schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Fetching the areas in reach (service role only)
-- ---------------------------------------------------------------------------

-- As claim_site_areas, around a position instead of the player's land: leases up to max_areas
-- areas in reach that need a fetch, nearest first, and returns each with the source filter;
-- areas another caller is fetching come back with a null source. Nothing for a player who
-- already has their first mines or has land.
create function public.claim_first_mine_areas(p_user uuid, p_lng float8, p_lat float8)
returns table (area bigint, source jsonb)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  r record;
begin
  select * into r from private.site_rules();
  if exists (select 1 from public.player_first_mines f where f.user_id = p_user)
    or exists (select 1 from public.claimed_cells c where c.user_id = p_user) then
    return;
  end if;

  return query
  with wanted as (
    select w.area as a, w.d from private.first_mine_areas(p_lng, p_lat) w
  ),
  todo as (
    select w.a
    from wanted w
    left join public.site_areas sa on sa.area = w.a
    where (sa.area is null or sa.fetched_at is null or sa.fetched_at < now() - r.refetch_after)
      and (sa.lease_until is null or sa.lease_until < now())
      and (sa.failed_at is null or sa.failed_at < now() - r.retry_after)
    order by w.d, w.a
    limit (select max_areas from private.first_mine_rules())
  ),
  leased as (
    insert into public.site_areas as sa (area, lease_until)
    select t.a, now() + r.lease from todo t
    on conflict on constraint site_areas_pkey do update
      set lease_until = excluded.lease_until
      where sa.lease_until is null or sa.lease_until < now()
    returning sa.area
  )
  select l.area, private.source_filter() from leased l
  union all
  -- Areas another request is fetching right now.
  select w.a, null::jsonb
  from wanted w
  join public.site_areas sa on sa.area = w.a
  where sa.lease_until >= now();
end;
$$;

comment on function public.claim_first_mine_areas(uuid, float8, float8) is
  'Service role only. Leases the areas within reach of a new player''s position that need a tile fetch and returns {area, source}; source is null for areas another caller is fetching. Nothing once the player has first mines or land.';

revoke all on function public.claim_first_mine_areas(uuid, float8, float8) from public, anon, authenticated;
grant execute on function public.claim_first_mine_areas(uuid, float8, float8) to service_role;

-- ---------------------------------------------------------------------------
-- The player's first mines
-- ---------------------------------------------------------------------------

-- Returns {ready, mines: [{id, lng, lat, captured}]}, nearest first.
--   - With first mines picked: those, wherever the player is now.
--   - Otherwise, with land: none (ready). First mines are for new players.
--   - Otherwise, while an area in reach hasn't loaded: none, ready false. Call again once the
--     sites Edge Function has fetched it. An area whose fetch failed doesn't hold the pick up.
--   - Otherwise: picks the nearest pick_count mines within radius_m (maybe fewer, or none) and
--     returns them. A pick of none isn't kept.
-- captured: the mine is on the player's land, or capturing it paid once (it may have been lost
-- to a surge since).
create function public.first_mines(p_lng float8, p_lat float8)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_at extensions.geometry;
  r record;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  v_at := private.check_position(p_lng, p_lat);
  select * into r from private.first_mine_rules();
  -- One pick per player: two calls at once wait for each other here.
  perform pg_advisory_xact_lock(hashtextextended('first_mines:' || v_user::text, 0));

  if not exists (select 1 from public.player_first_mines f where f.user_id = v_user) then
    if exists (select 1 from public.claimed_cells c where c.user_id = v_user) then
      return jsonb_build_object('ready', true, 'mines', '[]'::jsonb);
    end if;
    if exists (
      select 1
      from private.first_mine_areas(p_lng, p_lat) a
      left join public.site_areas sa on sa.area = a.area
      where sa.fetched_at is null and sa.failed_at is null
    ) then
      return jsonb_build_object('ready', false, 'mines', '[]'::jsonb);
    end if;

    insert into public.player_first_mines (user_id, site_id, rank)
    select v_user, m.id, row_number() over (order by m.d, m.id)
    from (
      select si.id, extensions.st_distance(si.geom::extensions.geography, v_at::extensions.geography) as d
      from public.sites si
      where si.kind = 'mine'
        -- the index's box first (degrees, wide enough at this latitude), then meters
        and extensions.st_dwithin(si.geom, v_at, r.radius_m / 111320.0 / cos(radians(p_lat)))
        and extensions.st_dwithin(si.geom::extensions.geography, v_at::extensions.geography, r.radius_m)
      order by d, si.id
      limit r.pick_count
    ) m;
  end if;

  return jsonb_build_object('ready', true, 'mines', coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', si.id,
        'lng', round(extensions.st_x(si.geom)::numeric, 7),
        'lat', round(extensions.st_y(si.geom)::numeric, 7),
        'captured',
          exists (select 1 from public.claimed_cells c where c.user_id = v_user and c.cell = si.cell)
          or exists (select 1 from public.economy_ledger l where l.user_id = v_user and l.reason = 'mine' and l.ref = si.id))
      order by f.rank)
    from public.player_first_mines f
    join public.sites si on si.id = f.site_id
    where f.user_id = v_user), '[]'::jsonb));
end;
$$;

comment on function public.first_mines(float8, float8) is
  'The signed-in player''s first mines, picked once near the given position while they have no land: {ready, mines: [{id, lng, lat, captured}]}. ready is false while areas in reach are still loading.';

revoke all on function public.first_mines(float8, float8) from public, anon;
grant execute on function public.first_mines(float8, float8) to authenticated;
