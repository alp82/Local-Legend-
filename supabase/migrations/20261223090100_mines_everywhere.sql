-- Mines all over the city (docs/economy.md, supabase/README.md#sites).
--
-- An hour's walk on the other side of the city could find no mine at all. Three reasons:
--
--   - A mine needs a landmark district, half a hectare of green, or blocks at least 40% built
--     over, two of each at most. That's about three in an area of 1.6 km, in the middle of its
--     largest parks and factories, and nothing in between.
--   - A mine under the Mist showed only within 150 m of the player's land. On the real streets of
--     Kraków, one walk of an hour in five passed none that close.
--   - Only four areas are fetched at a time, and the rest weren't reported as still to come, so
--     the app took them for areas with nothing in them.
--
-- So:
--
--   1. ingest_site_area fills in: a quarter of an area (about 800 m) left without a mine gets one
--      Sawmill or Quarry, where its greenest or most built-up spot has a street or a path to walk.
--      Gold Mines stay with the landmarks. The sites Edge Function sends those walkable points
--      (walk_points), as private.source_filter asks.
--   2. Mines show from 250 m. Around the castle there's more to see: every mine within 800 m of
--      it shows, whether or not the player walked near. Other places still show from 150 m.
--   3. Areas waiting for their turn are reported, and the app asks again.
--   4. A mine that appears on land the player already holds pays for its capture, as if they
--      had just walked there, the next time their mines pay.
--
-- On the same streets, an hour's walk now meets about four mines, and one in 300 meets none.
--
-- Every area is fetched again, a few at a time as players look at the map. Until then its old
-- mines stay, and a mine placed by the old rules keeps its place and its level.

set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

create function private.mine_rules(
  out part_zoom int,             -- Each part of an area at this zoom has a mine, if it can. 15: quarters, about 800 m.
  out spacing_m float8,          -- A filled-in mine is at least this far from every other mine of its area.
  out green_min_m2 float8,       -- Green in a grid cell (about 200 m) needed for a filled-in Sawmill.
  out min_building_cover float8, -- Share of a grid cell covered by buildings needed for a filled-in Quarry.
  out sight_m float8,            -- Mines this close to claimed land show as silhouettes.
  out home_sight_m float8        -- Mines this close to the castle show as silhouettes.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 15, 300.0, 1000.0, 0.05, 250.0, 800.0
$$;

comment on function private.mine_rules() is
  'Mines where the main rules (site_rules) place none, and from how far mines show. Placeholders.';

-- As in 20261115003111_sites_openfreemap.sql, plus walk: the streets and paths the Edge Function
-- picks walk_points on. The same places detours use (detour_spot_rules), without the private,
-- the closed, the indoor and the tunnels (detour_blockers).
create or replace function private.source_filter()
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $$
  select jsonb_build_object(
    'zoom', r.area_zoom,
    'grid', (2 ^ (r.grid_zoom - r.area_zoom))::int,
    'keys', (
      select jsonb_agg(jsonb_build_object('key', k.key, 'vals', to_jsonb(k.vals)) order by k.key, k.vals)
      from (
        select p.key, p.vals from private.place_rules() p
        union
        select g.key, g.vals from private.green_rules() g
        union
        select x.key, x.vals from private.exclude_rules() x where x.is_zone
      ) k),
    'walk', jsonb_build_object(
      'layer', 'transportation',
      'keys', (
        select jsonb_agg(jsonb_build_object('key', d.key, 'vals', to_jsonb(d.vals)) order by d.priority)
        from private.detour_spot_rules() d
        where d.geom = 'line'),
      'never', (
        select jsonb_agg(jsonb_build_object('key', b.key, 'vals', to_jsonb(b.vals)) order by b.key)
        from private.detour_blockers() b)))
  from private.site_rules() r
$$;

-- ---------------------------------------------------------------------------
-- Placing the mines
-- ---------------------------------------------------------------------------

-- As in 20261115003111_sites_openfreemap.sql, except where marked (New): p_data also has
--   walk_points: [[lon, lat] or null per grid cell, row-major from the north-west: the point on a
--     walkable street or path nearest the cell's center] (optional: without it nothing is filled in)
-- and every part_zoom tile of the area left without a mine gets a Sawmill or a Quarry at the walk
-- point of its greenest or most built-up grid cell (mine_rules). The same input still always
-- gives the same rows.
create or replace function public.ingest_site_area(p_area bigint, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
set client_min_messages = warning
as $$
declare
  r record;
  v_tile extensions.geometry;
  v_cells int;
  v_places int;
  v_mines int := 0;
  v_cover jsonb := p_data -> 'building_cover';
  c record;
  v_chosen extensions.geometry[] := array[]::extensions.geometry[];
  v_taken jsonb := '{}'::jsonb;
  -- New: filling in.
  f record;
  v_walk jsonb := p_data -> 'walk_points';
  v_part bigint;
  v_subtype text;
begin
  select * into r from private.site_rules();
  select * into f from private.mine_rules();
  v_cells := (4 ^ (r.grid_zoom - r.area_zoom))::int;

  if p_area is null or p_area < 0 or p_area >= (4 ^ r.area_zoom)::bigint then
    raise exception 'invalid area' using errcode = '22023';
  end if;
  if p_data is null or jsonb_typeof(p_data -> 'elements') <> 'array' then
    raise exception 'elements must be a JSON array' using errcode = '22023';
  end if;
  if v_cover is not null and (jsonb_typeof(v_cover) <> 'array' or jsonb_array_length(v_cover) <> v_cells) then
    raise exception 'building_cover must have % entries', v_cells using errcode = '22023';
  end if;
  if v_walk is not null and (jsonb_typeof(v_walk) <> 'array' or jsonb_array_length(v_walk) <> v_cells) then
    raise exception 'walk_points must have % entries', v_cells using errcode = '22023';
  end if;

  v_tile := private.tile_envelope(p_area, r.area_zoom);

  drop table if exists site_elements;
  create temp table site_elements on commit drop as
  with raw as (
    select e ->> 'id' as osm_id,
      coalesce(e -> 'tags', '{}'::jsonb) as tags,
      case when jsonb_typeof(e -> 'lat') = 'number' and jsonb_typeof(e -> 'lon') = 'number'
        then extensions.st_setsrid(extensions.st_makepoint((e ->> 'lon')::float8, (e ->> 'lat')::float8), 4326)
      end as pt,
      case when jsonb_typeof(e -> 'geometry') = 'object' then e -> 'geometry' end as gj
    from jsonb_array_elements(p_data -> 'elements') as e
    where (e ->> 'id') ~ '^((node|way|relation)/[0-9]+|hash/[0-9a-f]{16})$'
      and jsonb_typeof(coalesce(e -> 'tags', '{}'::jsonb)) = 'object'
  ),
  built as (
    select osm_id, tags, pt,
      (select extensions.st_collectionextract(extensions.st_makevalid(a), 3)
       from (select extensions.st_buildarea(extensions.st_setsrid(extensions.st_geomfromgeojson(gj), 4326)) as a) b
       where a is not null) as poly
    from raw
  )
  select distinct on (osm_id) osm_id, tags,
    extensions.st_transform(case when poly is not null and not extensions.st_isempty(poly) then poly end, 3857) as poly,
    extensions.st_transform(pt, 3857) as pt
  from built
  order by osm_id, (poly is not null) desc, (pt is not null) desc;

  drop table if exists site_zones;
  create temp table site_zones on commit drop as
  select poly from pg_temp.site_elements
  where poly is not null and private.is_zone(tags);

  drop table if exists site_new;
  create temp table site_new (
    id text primary key, kind text, subtype text, name text, geom extensions.geometry, tags jsonb, notability int
  ) on commit drop;

  -- Places.
  insert into pg_temp.site_new
  select case when e.osm_id like 'hash/%' then 'omt:' || substr(e.osm_id, 6) else 'osm:' || e.osm_id end,
    'place', pr.subtype, e.tags ->> 'name', p.g,
    (select coalesce(jsonb_object_agg(k, e.tags -> k), '{}'::jsonb) from unnest(r.kept_tags) k where e.tags ? k),
    pr.notability
  from pg_temp.site_elements e
  cross join lateral (
    select coalesce(e.pt, extensions.st_pointonsurface(e.poly)) as g
  ) p
  cross join lateral private.place_rule(e.tags, e.poly is not null
    and extensions.st_area(extensions.st_transform(e.poly, 4326)::extensions.geography) >= r.park_min_m2) pr
  where p.g is not null
    and private.tile_of(p.g, r.area_zoom) = p_area
    and not exists (select 1 from pg_temp.site_zones z where extensions.st_intersects(z.poly, p.g));

  get diagnostics v_places = row_count;

  -- Mines. Candidates in selection order; each must keep its distance.
  for c in
    with grid as (
      select i, private.area_grid_envelope(p_area, i) as env
      from generate_series(0, v_cells - 1) as i
    ),
    gold as (
      select 'gold_mine'::text as subtype, 1 as stage, private.tile_of(n.geom, r.grid_zoom)::text as key,
        null::text as name,
        extensions.st_centroid(extensions.st_collect(n.geom order by n.id)) as g,
        sum(n.notability)::float8 as score
      from pg_temp.site_new n
      where n.notability > 0
      group by private.tile_of(n.geom, r.grid_zoom)
      having sum(n.notability) >= r.gold_min_score
    ),
    green as (
      select 'sawmill'::text as subtype, 2 as stage, e.osm_id as key, e.tags ->> 'name' as name,
        extensions.st_intersection(e.poly, v_tile) as part
      from pg_temp.site_elements e
      where e.poly is not null and private.is_green(e.tags) and not private.is_excluded(e.tags)
        and extensions.st_intersects(e.poly, v_tile)
    ),
    saw as (
      select subtype, stage, key, name, extensions.st_pointonsurface(part) as g,
        extensions.st_area(extensions.st_transform(part, 4326)::extensions.geography) as score
      from green
      where not extensions.st_isempty(part)
    ),
    quarry as (
      select 'quarry'::text as subtype, 3 as stage,
        private.tile_of(extensions.st_centroid(g.env), r.grid_zoom)::text as key, null::text as name,
        extensions.st_centroid(g.env) as g,
        (v_cover ->> g.i)::float8 as score
      from grid g
      where v_cover is not null and jsonb_typeof(v_cover -> g.i) = 'number'
    )
    select * from gold
    union all select * from saw where score >= r.sawmill_min_m2
    union all select * from quarry where score >= r.quarry_min_building_cover
    order by stage, score desc, key
  loop
    continue when coalesce((v_taken ->> c.subtype)::int, 0) >=
      case c.subtype when 'gold_mine' then r.max_gold_mines when 'sawmill' then r.max_sawmills else r.max_quarries end;
    continue when exists (select 1 from pg_temp.site_zones z where extensions.st_intersects(z.poly, c.g));
    continue when exists (
      select 1 from unnest(v_chosen) m
      where extensions.st_distance(extensions.st_transform(m, 4326)::extensions.geography,
                                   extensions.st_transform(c.g, 4326)::extensions.geography) < r.mine_spacing_m);

    insert into pg_temp.site_new
    values ('mine:' || c.subtype || ':' || p_area || ':' || c.key, 'mine', c.subtype, c.name, c.g, '{}'::jsonb, 0);
    v_chosen := v_chosen || c.g;
    v_taken := jsonb_set(v_taken, array[c.subtype], to_jsonb(coalesce((v_taken ->> c.subtype)::int, 0) + 1));
    v_mines := v_mines + 1;
  end loop;

  -- New: the parts of the area still without a mine. What each of their grid cells could hold: a
  -- place to walk to (and none in a cemetery, a school or a rail yard), its green, its buildings.
  drop table if exists site_fill;
  create temp table site_fill on commit drop as
  with cells as (
    select i, private.area_grid_envelope(p_area, i) as env,
      case when jsonb_typeof(v_walk -> i) = 'array'
          and jsonb_typeof(v_walk -> i -> 0) = 'number' and jsonb_typeof(v_walk -> i -> 1) = 'number'
        then extensions.st_transform(extensions.st_setsrid(
          extensions.st_makepoint((v_walk -> i ->> 0)::float8, (v_walk -> i ->> 1)::float8), 4326), 3857)
      end as g
    from generate_series(0, v_cells - 1) as i
    where v_walk is not null
  ),
  placed as (
    select w.i, w.env, w.g, private.tile_of(w.g, r.grid_zoom) as key, private.tile_of(w.g, f.part_zoom) as part
    from cells w
    where w.g is not null and extensions.st_intersects(w.env, w.g)
      and not exists (select 1 from pg_temp.site_zones z where extensions.st_intersects(z.poly, w.g))
  )
  select p.key, p.part, p.g,
    case when jsonb_typeof(v_cover -> p.i) = 'number' then (v_cover ->> p.i)::float8 else 0 end as cover,
    coalesce((
      select sum(extensions.st_area(extensions.st_transform(extensions.st_intersection(e.poly, p.env), 4326)::extensions.geography))
      from pg_temp.site_elements e
      where e.poly is not null and private.is_green(e.tags) and not private.is_excluded(e.tags)
        and extensions.st_intersects(e.poly, p.env)), 0) as green_m2
  from placed p
  where not exists (select 1 from unnest(v_chosen) m where private.tile_of(m, f.part_zoom) = p.part);

  -- One mine for each, nowhere near another: of the kind the area has fewer of, when the part
  -- could hold either.
  for v_part in select distinct s.part from pg_temp.site_fill s order by 1 loop
    delete from pg_temp.site_fill s
    where exists (
      select 1 from unnest(v_chosen) m
      where extensions.st_distance(extensions.st_transform(m, 4326)::extensions.geography,
                                   extensions.st_transform(s.g, 4326)::extensions.geography) < f.spacing_m);
    select case
        when max(s.green_m2) >= f.green_min_m2 and max(s.cover) >= f.min_building_cover then
          case when coalesce((v_taken ->> 'sawmill')::int, 0) <= coalesce((v_taken ->> 'quarry')::int, 0) then 'sawmill' else 'quarry' end
        when max(s.green_m2) >= f.green_min_m2 then 'sawmill'
        when max(s.cover) >= f.min_building_cover then 'quarry'
      end into v_subtype
    from pg_temp.site_fill s where s.part = v_part;
    -- Fields and water: nothing to mine, or no way to walk there.
    continue when v_subtype is null;

    select s.key, s.g into c
    from pg_temp.site_fill s
    where s.part = v_part
    order by case v_subtype when 'sawmill' then s.green_m2 else s.cover end desc, s.key
    limit 1;

    insert into pg_temp.site_new
    values ('mine:' || v_subtype || ':' || p_area || ':' || c.key, 'mine', v_subtype, null, c.g, '{}'::jsonb, 0);
    v_chosen := v_chosen || c.g;
    v_taken := jsonb_set(v_taken, array[v_subtype], to_jsonb(coalesce((v_taken ->> v_subtype)::int, 0) + 1));
    v_mines := v_mines + 1;
  end loop;

  delete from public.sites where area = p_area;

  insert into public.sites (id, kind, subtype, name, geom, cell, area, tags, updated_at)
  select n.id, n.kind, n.subtype, n.name, extensions.st_transform(n.geom, 4326),
    private.tile_of(n.geom, (select cell_zoom from private.claim_rules())), p_area, n.tags, now()
  from pg_temp.site_new n
  on conflict (id) do update
    set kind = excluded.kind, subtype = excluded.subtype, name = excluded.name, geom = excluded.geom,
      cell = excluded.cell, area = excluded.area, tags = excluded.tags, updated_at = excluded.updated_at;

  -- New: without walk_points it came from the Edge Function before this change, still running for
  -- a moment while the new one deploys. The area is fetched again soon, to be filled in.
  insert into public.site_areas as sa (area, fetched_at, place_count, mine_count)
  values (p_area, case when v_walk is null then now() - r.refetch_after + interval '1 hour' else now() end, v_places, v_mines)
  on conflict on constraint site_areas_pkey do update
    set fetched_at = excluded.fetched_at, lease_until = null, failed_at = null, last_error = null,
      place_count = v_places, mine_count = v_mines;

  return jsonb_build_object('places', v_places, 'mines', v_mines);
end;
$$;

comment on function public.ingest_site_area(bigint, jsonb) is
  'Service role only. Replaces one area''s sites from a normalized vector tile. Returns {places, mines}.';

-- As in 20261115003111_sites_openfreemap.sql, plus the areas the castle sees mines in, and the
-- areas waiting for a later call, with a null source.
create or replace function public.claim_site_areas(
  p_user uuid, west float8, south float8, east float8, north float8, p_max int default null
)
returns table (area bigint, source jsonb)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  r record;
  v_box extensions.geometry;
  v_box3857 extensions.geometry;
  v_center extensions.geometry;
  v_s21 float8;
  v_k int;
  v_shift int;
  v_n21 bigint;
  v_nz bigint;
  -- New: the castle, and how far it sees mines, in cells.
  v_home bigint := private.home_cell(p_user);
  v_kh int;
begin
  select * into r from private.site_rules();
  v_box := private.check_bbox(west, south, east, north);
  v_box3857 := extensions.st_transform(v_box, 3857);
  v_center := extensions.st_centroid(v_box3857);
  v_s21 := private.cell_size_3857();
  v_n21 := (2 ^ (select cell_zoom from private.claim_rules()))::bigint;
  v_nz := (2 ^ r.area_zoom)::bigint;
  v_shift := (select cell_zoom from private.claim_rules()) - r.area_zoom;
  -- Silhouette range in cells, at the box edge farthest from the equator.
  v_k := ceil(greatest(r.silhouette_m, (select f.sight_m from private.mine_rules() f))
    * cosh(greatest(abs(extensions.st_ymin(v_box3857)), abs(extensions.st_ymax(v_box3857))) / 6378137.0)
    / v_s21)::int;
  v_kh := ceil((select f.home_sight_m from private.mine_rules() f)
    * cosh(greatest(abs(extensions.st_ymin(v_box3857)), abs(extensions.st_ymax(v_box3857))) / 6378137.0)
    / v_s21)::int;

  return query
  with box_tiles as (
    select private.tile_of(extensions.st_point(extensions.st_xmin(v_box3857), extensions.st_ymax(v_box3857), 3857), r.area_zoom) as nw,
           private.tile_of(extensions.st_point(extensions.st_xmax(v_box3857), extensions.st_ymin(v_box3857), 3857), r.area_zoom) as se
  ),
  cells as (
    select c.cell / v_n21 as x, c.cell % v_n21 as y
    from public.claimed_cells c
    where c.user_id = p_user
  ),
  near as (
    select ((c.x + dx) >> v_shift) as tx, ((c.y + dy) >> v_shift) as ty
    from cells c,
      unnest(array[-v_k, 0, v_k]) as dx,
      unnest(array[-v_k, 0, v_k]) as dy
    union
    -- New: around the castle.
    select ((v_home / v_n21 + dx) >> v_shift), ((v_home % v_n21 + dy) >> v_shift)
    from unnest(array[-v_kh, 0, v_kh]) as dx,
      unnest(array[-v_kh, 0, v_kh]) as dy
    where v_home is not null
  ),
  wanted as (
    select n.tx * v_nz + n.ty as a
    from near n, box_tiles b
    where n.tx between b.nw / v_nz and b.se / v_nz
      and n.ty between b.nw % v_nz and b.se % v_nz
  ),
  todo as (
    select w.a, row_number() over (
        order by extensions.st_distance(extensions.st_centroid(private.tile_envelope(w.a, r.area_zoom)), v_center), w.a) as rn
    from wanted w
    left join public.site_areas sa on sa.area = w.a
    where (sa.area is null or sa.fetched_at is null or sa.fetched_at < now() - r.refetch_after)
      and (sa.lease_until is null or sa.lease_until < now())
      and (sa.failed_at is null or sa.failed_at < now() - r.retry_after)
  ),
  leased as (
    insert into public.site_areas as sa (area, lease_until)
    select t.a, now() + r.lease from todo t
    where t.rn <= least(coalesce(p_max, r.max_areas_per_call), r.max_areas_per_call)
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
  where sa.lease_until >= now()
  union all
  -- New: areas waiting for their turn.
  select t.a, null::jsonb
  from todo t
  where t.rn > least(coalesce(p_max, r.max_areas_per_call), r.max_areas_per_call);
end;
$$;

comment on function public.claim_site_areas(uuid, float8, float8, float8, float8, int) is
  'Service role only. Leases areas near the player''s land or castle that need a tile fetch and returns {area, source}; source is null for areas another caller is fetching or that wait for the next call.';

-- ---------------------------------------------------------------------------
-- Seeing and holding them
-- ---------------------------------------------------------------------------

-- As in 20261213090000_building_powers.sql, except mines show from farther off (sight_m), and the
-- castle sees every mine around it (home_sight_m).
create or replace function public.get_sites(west float8, south float8, east float8, north float8)
returns table (id text, kind text, subtype text, name text, lng float8, lat float8, visibility text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_box extensions.geometry;
  r record;
  -- Grid constants, computed once: helper calls inside the query would run per row.
  v_s float8 := private.cell_size_3857();
  v_n bigint := (2 ^ (select cell_zoom from private.claim_rules()))::bigint;
  v_h constant float8 := 20037508.342789244;
  -- New: the castle, and how far it sees mines, on the map at its latitude.
  v_home extensions.geometry := private.home_point(v_user);
  v_hx float8 := extensions.st_x(v_home);
  v_hy float8 := extensions.st_y(v_home);
  v_hr float8 := (select f.home_sight_m from private.mine_rules() f) * cosh(v_hy / 6378137.0);
  v_sight float8 := (select f.sight_m from private.mine_rules() f);
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  v_box := private.check_bbox(west, south, east, north);
  select * into r from private.site_rules();

  return query
  with cand as (
    select si.id, si.kind, si.subtype, si.name, si.geom, si.cell,
      extensions.st_x(m.g) as px, extensions.st_y(m.g) as py,
      -- New: mines show from farther off.
      case when si.kind = 'mine' then v_sight else r.silhouette_m end * cosh(extensions.st_y(m.g) / 6378137.0) as rr
    from public.sites si
    cross join lateral (select extensions.st_transform(si.geom, 3857) as g) m
    where si.geom operator(extensions.&&) v_box
      and extensions.st_intersects(si.geom, v_box)
  ),
  scry as (
    select extensions.st_x(t.g) as zx, extensions.st_y(t.g) as zy, s.radius_m * cosh(extensions.st_y(t.g) / 6378137.0) as zr
    from public.spell_casts s
    cross join lateral (select extensions.st_transform(s.geom, 3857) as g) t
    where s.user_id = v_user and s.spell = 'scry' and s.until > now()
  ),
  vis as (
    select c.*,
      case
        when exists (select 1 from public.claimed_cells cc where cc.user_id = v_user and cc.cell = c.cell)
          then 'owned'
        -- Inside a Scry patch.
        when exists (select 1 from scry s where (c.px - s.zx) ^ 2 + (c.py - s.zy) ^ 2 <= s.zr ^ 2)
          then 'scried'
        -- New: a mine the castle sees.
        when c.kind = 'mine' and (c.px - v_hx) ^ 2 + (c.py - v_hy) ^ 2 <= v_hr ^ 2
          then 'silhouette'
        when exists (
          select 1
          from generate_series(floor((c.px - c.rr + v_h) / v_s)::bigint, floor((c.px + c.rr + v_h) / v_s)::bigint) as x,
            lateral (select sqrt(greatest(c.rr ^ 2 - (-v_h + (x + 0.5) * v_s - c.px) ^ 2, 0)) as half) hw
          where abs(-v_h + (x + 0.5) * v_s - c.px) <= c.rr
            and exists (
              select 1 from public.claimed_cells cc
              where cc.user_id = v_user
                and cc.cell between x * v_n + ceil((v_h - c.py - hw.half) / v_s - 0.5)::bigint
                                and x * v_n + floor((v_h - c.py + hw.half) / v_s - 0.5)::bigint)
        ) then 'silhouette'
      end as visibility
    from cand c
  )
  select v.id, v.kind, v.subtype,
    case when v.visibility in ('owned', 'scried') then v.name end,
    round(extensions.st_x(v.geom)::numeric, 7)::float8,
    round(extensions.st_y(v.geom)::numeric, 7)::float8,
    case when v.visibility = 'scried' then 'silhouette' else v.visibility end
  from vis v
  where v.visibility is not null
  order by v.visibility, v.id
  limit r.max_sites;
end;
$$;

-- As in 20261212090000_all_buildings.sql, except where marked (New).
create or replace function private.settle_mine_output(p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v public.player_economy := private.ensure_economy(p_user);
  v_today date;
  v_from date;
  v_max int := (select p.keep_tax_max_days from private.economy_placeholders() p);
  r record;
  v_days int;
  v_mines int := 0;
  v_gold numeric := 0;
  v_wood numeric := 0;
  v_stone numeric := 0;
begin
  -- One payer at a time.
  select * into v from public.player_economy where user_id = p_user for update;
  v_today := private.game_day(p_at, v.time_zone);
  v_from := coalesce(v.mines_paid_through, v_today - 1);
  if v_from >= v_today then
    return jsonb_build_object('days', 0, 'mines', 0, 'gold', 0, 'wood', 0, 'stone', 0);
  end if;
  -- New: a mine that appeared on the player's land since pays for its capture first.
  perform private.pay_mine_captures(p_user);
  for r in
    select private.mine_output(si.subtype, coalesce(pm.level, 1)) as o,
      private.game_day(cc.first_claimed_at, v.time_zone) as captured
    from public.claimed_cells cc
    join public.sites si on si.cell = cc.cell and si.kind = 'mine'
    left join public.player_mines pm on pm.user_id = p_user and pm.site_id = si.id
    where cc.user_id = p_user
  loop
    continue when r.o is null;
    -- The days after the last payment and after the capture, up to today.
    v_days := least(v_max, v_today - greatest(v_from, r.captured));
    continue when v_days <= 0;
    v_mines := v_mines + 1;
    case r.o ->> 'produces'
      when 'gold' then v_gold := v_gold + v_days * (r.o ->> 'perDay')::numeric;
      when 'wood' then v_wood := v_wood + v_days * (r.o ->> 'perDay')::numeric;
      when 'stone' then v_stone := v_stone + v_days * (r.o ->> 'perDay')::numeric;
      else null;
    end case;
  end loop;
  update public.player_economy set mines_paid_through = v_today where user_id = p_user;
  perform private.credit(p_user, 'mine_output', v_today::text, v_gold, v_wood, v_stone, 0, 0, 0,
    jsonb_build_object('mines', v_mines, 'from', v_from, 'through', v_today));
  return jsonb_build_object('days', v_today - v_from, 'mines', v_mines, 'gold', v_gold, 'wood', v_wood, 'stone', v_stone);
end;
$$;

-- ---------------------------------------------------------------------------
-- Every area again, with the new rules: a fetched_at this old is fetched on the next look. Not
-- null, which would mean never loaded (first_mines waits for those).
-- ---------------------------------------------------------------------------

update public.site_areas
set fetched_at = least(fetched_at, now() - (select r.refetch_after + interval '1 day' from private.site_rules() r))
where fetched_at is not null;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.claim_site_areas(uuid, float8, float8, float8, float8, int) from public, anon, authenticated;
revoke all on function public.ingest_site_area(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.claim_site_areas(uuid, float8, float8, float8, float8, int) to service_role;
grant execute on function public.ingest_site_area(bigint, jsonb) to service_role;
