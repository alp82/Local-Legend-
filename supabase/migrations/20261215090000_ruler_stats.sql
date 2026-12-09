-- The Ruler screen's record of the player's adventures, and what the kingdom earns each day.
--
-- get_ruler_stats() returns:
--   incomePerDay: {gold, wood, stone, crystal, gems}, what arrives each game day without walking:
--     the Keep tax (with the hero's tax bonus and the Grail Wonder's gold) and the daily output
--     of every mine on the player's land, at its level. Crystal and gems come only from walking.
--   totalKm: every km walked, all time (walk_sessions.distance_on_foot_m).
--   discoveredM2: all the land the player has ever held: what they hold now and what a surge
--     took back, counted once.
--   chestsFound: detour chests collected, all time.
-- Read-only; nothing is paid here (settle_keep_tax and settle_mine_output do that).

set lock_timeout = '3s';

create function private.ruler_stats(p_user uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with lv as (
    select private.keep_level(p_user) as keep
  ),
  tax as (
    select round(coalesce((private.economy_rules() -> 'buildings' -> 'keep' -> 'levels' -> (lv.keep - 1)
        -> 'effects' ->> 'goldTaxPerDay')::numeric, 0) * (1 + private.hero_bonus(p_user, 'tax')))
      + case when private.has_grail(p_user) then (select g.gold_per_day from private.grail_settings() g) else 0 end as gold
    from lv
  ),
  mines as (
    select x.o ->> 'produces' as produces, sum((x.o ->> 'perDay')::numeric) as per_day
    from (
      select private.mine_output(si.subtype, coalesce(pm.level, 1)) as o
      from public.claimed_cells cc
      join public.sites si on si.cell = cc.cell and si.kind = 'mine'
      left join public.player_mines pm on pm.user_id = p_user and pm.site_id = si.id
      where cc.user_id = p_user
    ) x
    where x.o is not null
    group by 1
  ),
  held as (
    select c.cell from public.claimed_cells c where c.user_id = p_user
    union
    select l.cell from public.surge_lost_cells l where l.user_id = p_user
  ),
  -- Ground area of a cell, as in get_territory: Mercator scale at latitude L is cosh(y / R).
  discovered as (
    select coalesce(sum((k.s / cosh((20037508.342789244 - ((h.cell % k.n) + 0.5) * k.s) / 6378137.0)) ^ 2), 0) as m2
    from held h,
      (select private.cell_size_3857() as s, (2 ^ r.cell_zoom)::bigint as n from private.claim_rules() r) k
  )
  select jsonb_build_object(
    'incomePerDay', jsonb_build_object(
      'gold', (select gold from tax) + coalesce((select per_day from mines where produces = 'gold'), 0),
      'wood', coalesce((select per_day from mines where produces = 'wood'), 0),
      'stone', coalesce((select per_day from mines where produces = 'stone'), 0),
      'crystal', 0,
      'gems', 0),
    'totalKm', round(coalesce((select sum(w.distance_on_foot_m) from public.walk_sessions w where w.user_id = p_user), 0)::numeric / 1000, 2),
    'discoveredM2', round((select m2 from discovered)::numeric, 1),
    'chestsFound', (select count(*) from public.detour_offers d where d.user_id = p_user and d.collected_at is not null))
$$;

comment on function private.ruler_stats(uuid) is
  'The Ruler screen''s figures: {incomePerDay: {gold, wood, stone, crystal, gems}, totalKm, discoveredM2, chestsFound}.';

create function public.get_ruler_stats()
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
  return private.ruler_stats(v_user);
end;
$$;

comment on function public.get_ruler_stats() is
  'The caller''s daily income, all-time km walked, land ever held and chests found, for the Ruler screen.';

revoke all on function private.ruler_stats(uuid) from public, anon, authenticated;
revoke all on function public.get_ruler_stats() from public, anon;
grant execute on function public.get_ruler_stats() to authenticated;
