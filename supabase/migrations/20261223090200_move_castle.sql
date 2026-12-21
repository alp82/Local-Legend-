-- Moving the castle (docs/kingdom.md).
--
-- The castle stands on the first cell the player claimed: where their first walk began, which
-- isn't always where they live or want to play. Everything near it is measured from there: the
-- 150 m the Mist never takes, detours, lairs, scouts and the army's marches, and the mines it sees.
--
-- public.move_castle(lat, lng) puts it anywhere on the player's own land, once a game day. The
-- day's detours not collected yet are made again around the new place (and tomorrow's, when Far
-- Sight already showed them). Lairs and marches already out stay as they are: tomorrow's lairs
-- gather around the new place.

set lock_timeout = '3s';

alter table public.player_homes add column moved_at timestamptz null;

comment on table public.player_homes is
  'Home of each player, their castle: the zoom 21 cell at the center of the 150 m home clearing. The first cell the player claimed, until they move it (move_castle).';
comment on column public.player_homes.moved_at is
  'When the player last moved the castle, or null if it stands where it began.';

create function private.castle_rules(
  out snap_m float8  -- A spot this close to the player's land counts as on it: its nearest cell.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 40.0
$$;

comment on function private.castle_rules() is 'Moving the castle: how close to the player''s land a spot must be.';

-- Moves the castle to the player's cell nearest a point. Returns {ok, lat, lng, nextAt}, or
-- {ok: false, reason}: no_land (no castle yet), not_your_land, or once_a_day (with nextAt). The
-- place it already stands on is ok and changes nothing, so a retry is safe.
create function private.move_castle(p_user uuid, p_lat float8, p_lng float8, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
set client_min_messages = warning
as $$
declare
  v public.player_economy := private.ensure_economy(p_user);
  h public.player_homes;
  v_n bigint := (2 ^ (select r.cell_zoom from private.claim_rules() r))::bigint;
  v_s float8 := private.cell_size_3857();
  v_g extensions.geometry;
  v_px float8;
  v_py float8;
  v_r float8;
  v_cell bigint;
  v_today date;
  v_next timestamptz;
  v_tomorrow boolean;
  v_at extensions.geometry;
begin
  if p_lat is null or p_lng is null or p_lat not between -85 and 85 or p_lng not between -180 and 180 then
    raise exception 'a castle needs a point' using errcode = '22023';
  end if;
  -- One move at a time.
  select * into v from public.player_economy where user_id = p_user for update;
  perform private.fix_homes(p_user);
  select * into h from public.player_homes ph where ph.user_id = p_user for update;
  if h.user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_land');
  end if;
  v_today := private.game_day(p_at, v.time_zone);
  v_next := private.game_day_start(v_today + 1, v.time_zone);

  -- The player's cell nearest the point, in its own columns of cells.
  v_g := extensions.st_transform(extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326), 3857);
  v_px := (extensions.st_x(v_g) + 20037508.342789244) / v_s;
  v_py := (20037508.342789244 - extensions.st_y(v_g)) / v_s;
  v_r := (select c.snap_m from private.castle_rules() c) * private.mercator_scale(extensions.st_y(v_g)) / v_s;
  select near.cell into v_cell
  from (
    select cc.cell, (cc.cell / v_n + 0.5 - v_px) ^ 2 + (cc.cell % v_n + 0.5 - v_py) ^ 2 as d
    from generate_series(floor(v_px - v_r)::bigint, floor(v_px + v_r)::bigint) as x
    join public.claimed_cells cc on cc.user_id = p_user
      and cc.cell between x * v_n + floor(v_py - v_r)::bigint and x * v_n + floor(v_py + v_r)::bigint
  ) near
  where near.d <= (v_r + 0.71) ^ 2
  order by near.d, near.cell
  limit 1;
  if v_cell is null then
    return jsonb_build_object('ok', false, 'reason', 'not_your_land');
  end if;

  if v_cell <> h.cell then
    if h.moved_at is not null and private.game_day(h.moved_at, v.time_zone) >= v_today then
      return jsonb_build_object('ok', false, 'reason', 'once_a_day', 'nextAt', v_next);
    end if;
    update public.player_homes ph set cell = v_cell, moved_at = p_at where ph.user_id = p_user;

    -- The detours around the old place go; the day's empty slots fill around the new one.
    v_tomorrow := exists (select 1 from public.detour_offers o where o.user_id = p_user and o.game_day > v_today);
    delete from public.detour_offers o where o.user_id = p_user and o.game_day >= v_today and o.collected_at is null;
    delete from public.detour_days d where d.user_id = p_user and d.game_day >= v_today;
    perform private.generate_detour_offers(p_user, p_at);
    if v_tomorrow then
      -- As Far Sight makes them (cast_spell): tomorrow's record goes until tomorrow.
      perform private.generate_detour_offers(p_user, v_next + interval '1 second');
      delete from public.detour_days d where d.user_id = p_user and d.game_day > v_today;
    end if;
  end if;

  v_at := extensions.st_transform(private.home_point(p_user), 4326);
  return jsonb_build_object('ok', true, 'lat', extensions.st_y(v_at), 'lng', extensions.st_x(v_at), 'nextAt', v_next);
end;
$$;

comment on function private.move_castle(uuid, float8, float8, timestamptz) is
  'Moves a player''s castle to their own land, once a game day, and makes the day''s open detours again around it.';

create function public.move_castle(p_lat float8, p_lng float8)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  return private.move_castle(v_user, p_lat, p_lng, now());
end;
$$;

comment on function public.move_castle(float8, float8) is
  'Moves the caller''s castle to the point, on their own land, once a game day. Returns {ok, lat, lng, nextAt} or {ok: false, reason}.';

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.move_castle(float8, float8) from public, anon;
grant execute on function public.move_castle(float8, float8) to authenticated;
