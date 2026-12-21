-- Detours go around the castle every day (docs/detours.md).
--
-- From Monday to Friday, offers were placed around the castle, and on Saturday and Sunday around
-- the routes the player walked in the last four weeks. So a walk on the other side of the city
-- put a weekend's offers over there, with the 30 to 40 minute expedition starting from it. Now
-- every day's offers start from the castle: short ones around it, longer ones farther out, and
-- the weekend's expedition farthest. A player without a castle yet (no land) still gets offers
-- around where they walk or are.
--
-- Offers already made for a day stay; the next day's go around the castle.

set lock_timeout = '3s';

-- ISO weekdays (1 = Monday … 7 = Sunday) whose offers are placed around home: all of them.
create or replace function private.detour_home_days()
returns int[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select array[1, 2, 3, 4, 5, 6, 7]
$$;

comment on function private.detour_home_days() is
  'Weekdays (ISO, 1 = Monday) whose detour offers are placed around the castle instead of the player''s routes (docs/detours.md): every day.';

-- As in 20261217090000_detours_outside.sql, except where marked (New).
create or replace function private.generate_detour_offers(
  p_user uuid, p_at timestamptz, p_lat float8 default null, p_lng float8 default null
)
returns jsonb
language plpgsql
set search_path = ''
set client_min_messages = warning
as $$
declare
  d record;
  a record;
  v public.player_economy := private.ensure_economy(p_user);
  v_rules jsonb := private.economy_rules();
  v_day date;
  v_from timestamptz;
  v_until timestamptz;
  v_target int;
  v_have int;
  v_slot int;
  v_band text;
  v_bmin int;
  v_bmax int;
  v_k float8;
  v_missing int := 0;
  v_added int := 0;
  v_tavern int;
  v_gem float8;
  v_crystal float8;
  v_u float8;
  v_kind text;
  -- Whether any spot in reach lies outside the player's land.
  v_outside boolean;
  c record;
begin
  select * into d from private.detour_rules();

  -- The day never goes back: after a time zone change to the west, it stays
  -- at the latest day already generated.
  select greatest(private.game_day(p_at, v.time_zone), max(x.game_day)) into v_day
  from public.detour_days x where x.user_id = p_user;
  v_from := private.game_day_start(v_day, v.time_zone);
  v_until := private.game_day_start(v_day + 1, v.time_zone);

  select count(*) into v_have from public.detour_offers o where o.user_id = p_user and o.game_day = v_day;
  v_target := private.detour_offers_per_day(p_user);
  select * into a from private.detour_anchors(p_user, v_day, p_lat, p_lng);

  if v_have < v_target and a.route is not null then
    v_k := private.mercator_scale(extensions.st_y(extensions.st_centroid(a.route)));

    select count(*) into v_missing
    from private.detour_route_areas(a.route) w
    left join public.detour_spot_areas da on da.area = w.area
    where da.fetched_at is null;

    -- Built in one statement: API sessions load safeupdate, which refuses an
    -- UPDATE without a WHERE clause, even on a temporary table.
    drop table if exists detour_candidates;
    create temp table detour_candidates on commit drop as
    with near as (
      select sp.id, sp.kind, sp.subtype, sp.name, sp.geom,
        extensions.st_transform(sp.geom, 3857) as g,
        case sp.kind when 'place' then 1 when 'park' then 2 when 'square' then 3 when 'path' then 4 else 5 end as priority,
        private.unit_hash(p_user::text || v_day::text || sp.id::text) as h
      from public.detour_spots sp
      where sp.geom operator(extensions.&&) extensions.st_transform(
          extensions.st_expand(a.route, private.detour_max_off_route_m() * v_k), 4326)
        and not exists (
          select 1 from public.detour_offers o
          where o.user_id = p_user and o.spot_id = sp.id and o.game_day > v_day - d.repeat_after_days)
    ),
    measured as (
      select n.*, extensions.st_distance(n.g, a.route) / v_k as off_m, extensions.st_closestpoint(a.route, n.g) as anchor
      from near n
    )
    select m.*, private.detour_added_m(m.off_m) as added_m,
      round(private.detour_added_m(m.off_m) / d.walk_speed_mps / 60)::int as added_min,
      -- The spot's cell isn't the player's land.
      not exists (
        select 1 from public.claimed_cells cc
        where cc.user_id = p_user and cc.cell = private.tile_of(m.g, (select r.cell_zoom from private.claim_rules() r))
      ) as outside
    from measured m;

    -- When any spot in reach lies outside the player's land, only those are offered, so a
    -- detour leads out past the border instead of back over the same streets.
    select exists (select 1 from detour_candidates dc where dc.outside) into v_outside;

    v_tavern := private.building_level(p_user, 'tavern');
    v_gem := case when v_tavern > 0
      then (v_rules -> 'buildings' -> 'tavern' -> 'levels' -> (v_tavern - 1) -> 'effects' ->> 'gemOfferShare')::float8
      else (v_rules -> 'detours' ->> 'gemOfferShare')::float8 end;
    v_crystal := (v_rules -> 'detours' ->> 'crystalOfferShare')::float8;

    -- New: the empty slots, not the ones after the last: moving the castle takes away the day's
    -- offers not collected yet, whatever their slots.
    for v_slot in
      select s from generate_series(1, v_target) s
      where not exists (
        select 1 from public.detour_offers o
        where o.user_id = p_user and o.game_day = v_day and o.slot = s)
      order by s
    loop
      v_band := case
        when extract(isodow from v_day) in (6, 7) and v_slot = v_target then 'expedition'
        when v_slot % 2 = 1 then 'short'
        else 'long' end;
      v_bmin := (d.bands -> v_band ->> 'min')::int;
      v_bmax := (d.bands -> v_band ->> 'max')::int;

      select dc.* into c
      from detour_candidates dc
      where dc.added_min between v_bmin and v_bmax
        and (dc.outside or not v_outside)
        and not exists (
          select 1 from public.detour_offers o
          where o.user_id = p_user and o.game_day = v_day
            and (o.spot_id = dc.id
              or extensions.st_dwithin(extensions.st_transform(o.geom, 3857), dc.g, d.offer_spacing_m * v_k)))
      order by dc.priority, dc.h, dc.id
      limit 1;

      if not found and v_missing = 0 then
        select dc.* into c
        from detour_candidates dc
        where dc.added_min >= (d.bands -> 'short' ->> 'min')::int
          and dc.added_min <= (d.bands -> 'expedition' ->> 'max')::int
          and (dc.outside or not v_outside)
          and not exists (
            select 1 from public.detour_offers o
            where o.user_id = p_user and o.game_day = v_day
              and (o.spot_id = dc.id
                or extensions.st_dwithin(extensions.st_transform(o.geom, 3857), dc.g, d.offer_spacing_m * v_k)))
        order by least(abs(dc.added_min - v_bmin), abs(dc.added_min - v_bmax)), dc.priority, dc.h, dc.id
        limit 1;
      end if;

      exit when not found;

      v_u := private.unit_hash(p_user::text || v_day::text || 'reward' || v_slot::text);
      v_kind := case when v_u < v_gem then 'gem' when v_u < v_gem + v_crystal then 'crystal' else 'common' end;

      insert into public.detour_offers (user_id, game_day, slot, spot_id, spot_kind, spot_subtype, name, geom, anchor,
        band, off_route_m, added_m, added_min, reward_kind, reward, xp, valid_from, valid_until, created_at)
      values (p_user, v_day, v_slot, c.id, c.kind, c.subtype, c.name, c.geom,
        extensions.st_transform(c.anchor, 4326), v_band, round(c.off_m::numeric, 1), round(c.added_m::numeric, 1),
        c.added_min, v_kind, private.detour_reward(v_kind, v_band), (private.detour_band_rewards() -> v_band ->> 'xp')::numeric,
        v_from, v_until, p_at);
      v_added := v_added + 1;
    end loop;
  end if;

  insert into public.detour_days as x (user_id, game_day, source, generated_at, updated_at)
  values (p_user, v_day, a.source, p_at, p_at)
  on conflict (user_id, game_day) do update
  set source = coalesce(x.source, excluded.source), updated_at = excluded.updated_at;

  return jsonb_build_object('gameDay', v_day, 'source', coalesce(
      (select x.source from public.detour_days x where x.user_id = p_user and x.game_day = v_day), a.source),
    'added', v_added, 'missingAreas', v_missing, 'validFrom', v_from, 'validUntil', v_until);
end;
$$;
