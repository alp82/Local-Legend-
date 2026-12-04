-- Small fenced-in pockets fill themselves, and the app hears about captured
-- mines and opened chests (docs/camps.md#reclaiming-land, docs/detours.md#collecting-an-offer).
--
-- Pockets: when a walk claims land, any unclaimed area it closes off that is
-- completely enclosed by the player's land and no bigger than max_area_m2
-- (a courtyard, the strip between two parallel streets, a condo block) is
-- claimed too, for free: no walking pay, no XP. Bigger pockets stay for the
-- army to reclaim (docs/camps.md#reclaiming-land) or for walking. A pocket
-- that holds land a surge took stays too: that's the army's to reclaim.
--
-- News: public.get_news() lists the mines that came onto the player's land and
-- the chests (detour offers) they opened in the last 7 days. The app keeps
-- which ones it has shown and shows each new one once.

set lock_timeout = '3s';

create function private.pocket_settings(
  out max_area_m2 numeric -- A fenced-in pocket up to this area fills itself.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 20000
$$;

comment on function private.pocket_settings() is 'Small fenced-in pockets: a placeholder until the economy sheet has it (docs/camps.md).';

-- Claims the small fenced-in pockets next to p_cells (cells just claimed):
-- from each unclaimed neighbor, a flood fill over unclaimed cells that gives
-- up once it holds more than max_area_m2. A fill that ends first is a
-- fenced-in pocket. Returns the number of cells claimed.
create function private.fill_pockets(p_user uuid, p_cells bigint[], p_at timestamptz)
returns int
language plpgsql
set search_path = ''
as $$
declare
  v_n bigint := (2 ^ (select r.cell_zoom from private.claim_rules() r))::bigint;
  v_s float8 := private.cell_size_3857();
  v_h constant float8 := 20037508.342789244;
  v_area numeric := (select p.max_area_m2 from private.pocket_settings() p);
  v_seed bigint;
  v_max int;
  v_comp bigint[];
  v_front bigint[];
  v_next bigint[];
  v_open boolean;
  v_count int;
  v_filled int := 0;
  -- Cells of fills that gave up: open Mist, or a pocket too big.
  v_seen bigint[] := '{}';
begin
  for v_seed in
    select distinct nb.c
    from unnest(p_cells) s (c)
    cross join lateral (values (s.c + v_n), (s.c - v_n), (s.c + 1), (s.c - 1)) nb (c)
    where not exists (select 1 from public.claimed_cells cc where cc.user_id = p_user and cc.cell = nb.c)
    order by 1
  loop
    continue when v_seed = any (v_seen)
      or exists (select 1 from public.claimed_cells cc where cc.user_id = p_user and cc.cell = v_seed);
    -- Cells of the seed's size (meters) that fit in max_area_m2.
    v_max := floor(v_area / ((v_s / private.mercator_scale(v_h - (v_seed % v_n + 0.5) * v_s)) ^ 2))::int;
    v_comp := array[v_seed];
    v_front := v_comp;
    v_open := false;
    loop
      select array_agg(distinct nb.c) into v_next
      from unnest(v_front) f (c)
      cross join lateral (values (f.c + v_n), (f.c - v_n), (f.c + 1), (f.c - 1)) nb (c)
      where not (nb.c = any (v_comp))
        and not exists (select 1 from public.claimed_cells cc where cc.user_id = p_user and cc.cell = nb.c);
      exit when v_next is null;
      v_comp := v_comp || v_next;
      if cardinality(v_comp) > v_max then
        v_open := true;
        exit;
      end if;
      v_front := v_next;
    end loop;

    if v_open or exists (select 1 from public.surge_lost_cells l where l.user_id = p_user and l.cell = any (v_comp)) then
      v_seen := v_seen || v_comp;
    else
      insert into public.claimed_cells (user_id, cell, first_claimed_at)
      select p_user, c, p_at from unnest(v_comp) c
      on conflict (user_id, cell) do nothing;
      get diagnostics v_count = row_count;
      v_filled := v_filled + v_count;
    end if;
  end loop;
  return v_filled;
end;
$$;

comment on function private.fill_pockets(uuid, bigint[], timestamptz) is
  'Claims the fenced-in pockets up to pocket_settings().max_area_m2 next to the given cells, for free. Returns the cells claimed.';

-- Claiming a walk, then the pockets it closed: the walk's claim is unchanged
-- (renamed), and this wrapper keeps the name every caller uses.
alter function private.claim_settled(uuid, text, timestamptz, timestamptz, text) rename to claim_walk;

create function private.claim_settled(
  p_user uuid, p_session text, p_from timestamptz, p_to timestamptz, p_ref text,
  out new_cells int, out reward jsonb, out detours jsonb
)
language plpgsql
set search_path = ''
as $$
begin
  select c.new_cells, c.reward, c.detours into new_cells, reward, detours
  from private.claim_walk(p_user, p_session, p_from, p_to, p_ref) c;
  if new_cells > 0 then
    -- The cells the walk claimed in this range carry its times.
    perform private.fill_pockets(p_user,
      array(select cc.cell from public.claimed_cells cc
            where cc.user_id = p_user and cc.first_claimed_at between p_from and p_to),
      p_to);
  end if;
end;
$$;

comment on function private.claim_settled(uuid, text, timestamptz, timestamptz, text) is
  'Claims the settled walking in [p_from, p_to] (private.claim_walk), then the small fenced-in pockets it closed.';

-- The pockets already there: fill them once for every player.
do $$
declare
  u uuid;
begin
  for u in select distinct cc.user_id from public.claimed_cells cc loop
    perform private.fill_pockets(u,
      array(select cc.cell from public.claimed_cells cc where cc.user_id = u),
      now());
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- News
-- ---------------------------------------------------------------------------

create index if not exists sites_mine_cell_idx on public.sites (cell) where kind = 'mine';

-- {mines: [{id, subtype, name, lat, lng, at}], chests: [{id, name, rewardKind,
-- reward, xp, at}]}: what came onto the player's land and what they opened in
-- the last 7 days, oldest first.
create function public.get_news()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_since timestamptz := now() - interval '7 days';
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'mines', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', si.id, 'subtype', si.subtype, 'name', si.name,
          'lat', round(extensions.st_y(si.geom)::numeric, 7), 'lng', round(extensions.st_x(si.geom)::numeric, 7),
          'at', cc.first_claimed_at)
        order by cc.first_claimed_at, si.id)
      from public.claimed_cells cc
      join public.sites si on si.cell = cc.cell and si.kind = 'mine'
      where cc.user_id = v_user and cc.first_claimed_at > v_since), '[]'::jsonb),
    'chests', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', o.id, 'name', o.name, 'rewardKind', o.reward_kind, 'reward', o.reward, 'xp', o.xp,
          'at', o.collected_at)
        order by o.collected_at, o.id)
      from public.detour_offers o
      where o.user_id = v_user and o.collected_at > v_since), '[]'::jsonb));
end;
$$;

comment on function public.get_news() is
  'The mines that came onto the caller''s land and the chests they opened in the last 7 days, for the app to announce once.';

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.get_news() from public, anon;
grant execute on function public.get_news() to authenticated;
