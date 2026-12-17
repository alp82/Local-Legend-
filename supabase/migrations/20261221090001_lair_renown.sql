-- Lair renown (docs/camps.md, "Renown"): lairs grow with the player who beats them.
--
-- Each lair tier keeps a renown per player, from 0. Winning a fight against a
-- lair of a tier raises it by 1, losing one lowers it by 1 (a trap is a loss),
-- between 0 and max_renown. A lair is placed with its tier's renown: its Defense,
-- gold, wood and stone × (1 + step)^renown, on top of the Keep's growth. So a
-- player who keeps winning meets harder and richer lairs, one who loses meets
-- easier ones, and none is ever weaker than the Keep alone makes it. Today's
-- lairs keep the renown they were placed with; it shows from the next game day.
--
-- Unlike growth by army strength, recruiting doesn't make lairs harder: only
-- winning does, and it pays more for it.

set lock_timeout = '3s';

create function private.renown_settings(
  out step numeric,      -- Each point of renown: Defense, gold, wood and stone × (1 + this).
  out max_renown int     -- Renown stops here (× 4.66 at 0.08).
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 0.08, 20
$$;

create table public.lair_renown (
  user_id uuid not null references auth.users (id) on delete cascade,
  tier int not null check (tier between 1 and 3),
  renown int not null default 0 check (renown >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, tier)
);

comment on table public.lair_renown is
  'Each player''s renown per lair tier: +1 for a fight won, -1 for one lost. Lairs are placed with it. Written only by the lair functions.';

revoke all on table public.lair_renown from anon, authenticated;
alter table public.lair_renown enable row level security;

alter table public.mist_camps add column renown int not null default 0;
comment on column public.mist_camps.renown is
  'The tier''s renown when the lair was placed: its Defense and loot include (1 + step)^renown.';

-- After a lair fight: renown +1 for a win, -1 for a loss.
create function private.lair_renown_after_fight()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tier int;
  v_step int := case when (new.result ->> 'won')::boolean then 1 else -1 end;
  rn record;
begin
  select c.tier into v_tier from public.mist_camps c where c.id = new.camp_id;
  if v_tier is null then
    return null;
  end if;
  select * into rn from private.renown_settings();
  insert into public.lair_renown as r (user_id, tier, renown, updated_at)
  values (new.user_id, v_tier, least(rn.max_renown, greatest(0, v_step)), new.fought_at)
  on conflict (user_id, tier) do update
    set renown = least(rn.max_renown, greatest(0, r.renown + v_step)), updated_at = excluded.updated_at;
  return null;
end;
$$;

create trigger marches_lair_renown
after update of fought_at on public.marches
for each row
when (old.fought_at is null and new.fought_at is not null and new.kind = 'camp')
execute function private.lair_renown_after_fight();

-- A player's renown for a lair tier.
create function private.lair_renown_of(p_user uuid, p_tier int)
returns int
language sql
stable
set search_path = ''
as $$
  select coalesce((select r.renown from public.lair_renown r where r.user_id = p_user and r.tier = p_tier), 0)
$$;

-- As in 20261211090000_balance_pass.sql, except where marked.
create or replace function private.ensure_camps(p_user uuid, p_at timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  s record;
  ls record;
  v_day date := private.game_day(p_at, private.player_time_zone(p_user));
  v_home extensions.geometry := private.home_point(p_user);
  v_k float8;
  v_keep int;
  v_zoom int := (select r.cell_zoom from private.claim_rules() r);
  t jsonb;
  v_spot record;
  v_d numeric;
  v_l numeric;
  rn record;
  v_renown int;
  v_r numeric;
  v_base_defense numeric;
  v_base_loot jsonb;
  v_total numeric;
  v_roll numeric;
  v_scenario jsonb;
  sc jsonb;
  f record;
  v_signup date := private.signup_day(p_user);
  v_safe boolean;
begin
  if v_home is null then
    return;
  end if;
  select * into s from private.camp_settings();
  select * into ls from private.lair_settings();
  select * into f from private.founding_settings();
  select * into rn from private.renown_settings();
  v_k := private.mercator_scale(extensions.st_y(v_home));
  v_keep := private.keep_level(p_user);
  -- The Keep compounds, like the Walls and building costs.
  v_d := power(1 + s.keep_defense_growth, greatest(v_keep, 1) - 1);
  v_l := power(1 + s.keep_loot_growth, greatest(v_keep, 1) - 1);

  for t in select value from jsonb_array_elements(s.tiers) order by (value ->> 'tier')::int loop
    continue when exists (
      select 1 from public.mist_camps c where c.user_id = p_user and c.day = v_day and c.tier = (t ->> 'tier')::int);

    select sp.id, sp.kind, sp.subtype, sp.name, sp.geom,
      extensions.st_distance(extensions.st_transform(sp.geom, 3857), v_home) / v_k as dist_m
    into v_spot
    from public.detour_spots sp
    where sp.geom operator(extensions.&&) extensions.st_transform(
        extensions.st_expand(v_home, (t ->> 'maxM')::float8 * v_k), 4326)
      and sp.kind = any (s.spot_kinds)
      and extensions.st_distance(extensions.st_transform(sp.geom, 3857), v_home) / v_k
        between (t ->> 'minM')::float8 and (t ->> 'maxM')::float8
      and not exists (
        select 1 from public.claimed_cells cc
        where cc.user_id = p_user and cc.cell = private.tile_of(extensions.st_transform(sp.geom, 3857), v_zoom))
      and not exists (
        select 1 from public.mist_camps c
        where c.user_id = p_user and c.day = v_day
          and extensions.st_distance(extensions.st_transform(c.geom, 3857), extensions.st_transform(sp.geom, 3857))
            < s.min_apart_m * v_k)
    order by private.unit_hash(p_user::text || v_day::text || (t ->> 'tier') || sp.id::text), sp.id
    limit 1;

    continue when not found;

    -- In the founding week, the first tiers' lairs never hide a trap or a war host.
    v_safe := v_signup is not null and v_day - v_signup between 0 and f.lair_days - 1
      and (t ->> 'tier')::int = any (f.lair_tiers);
    select sum((e ->> 'weight')::numeric) into v_total
    from jsonb_array_elements(ls.scenarios) e
    where not (v_safe and e ->> 'id' = any (f.lair_excluded));

    -- The scenario: the first whose running weight passes the roll.
    v_roll := private.unit_hash(p_user::text || v_day::text || (t ->> 'tier') || ':scenario')::numeric * v_total;
    v_scenario := null;
    for sc in select value from jsonb_array_elements(ls.scenarios) loop
      continue when v_safe and sc ->> 'id' = any (f.lair_excluded);
      v_roll := v_roll - (sc ->> 'weight')::numeric;
      if v_roll < 0 then
        v_scenario := sc;
        exit;
      end if;
    end loop;
    v_scenario := coalesce(v_scenario, ls.scenarios -> 0);

    -- Renown: the tier's renown grows Defense, gold, wood and stone on top of the Keep.
    v_renown := private.lair_renown_of(p_user, (t ->> 'tier')::int);
    v_r := power(1 + rn.step, v_renown);
    v_base_defense := round((t ->> 'defense')::numeric * v_d * v_r);
    v_base_loot := jsonb_build_object(
      'gold', round((t -> 'loot' ->> 'gold')::numeric * v_l * v_r, -1),
      'wood', round((t -> 'loot' ->> 'wood')::numeric * v_l * v_r),
      'stone', round((t -> 'loot' ->> 'stone')::numeric * v_l * v_r),
      -- Crystal, gems and XP grow with neither.
      'crystal', (t -> 'loot' ->> 'crystal')::numeric,
      'gems', (t -> 'loot' ->> 'gems')::numeric,
      'xp', (t -> 'loot' ->> 'xp')::numeric);

    insert into public.mist_camps (user_id, week, day, tier, kind, spot_id, spot_kind, spot_subtype, name, geom,
      distance_m, scenario, base_defense, base_loot, defense, loot, renown, created_at)
    values (p_user, private.game_week(v_day), v_day, (t ->> 'tier')::int, t ->> 'kind', v_spot.id, v_spot.kind,
      v_spot.subtype, v_spot.name, v_spot.geom, round(v_spot.dist_m::numeric), v_scenario ->> 'id',
      v_base_defense, v_base_loot, round(v_base_defense * (v_scenario ->> 'defense')::numeric),
      private.lair_loot(v_base_loot, v_scenario), v_renown, p_at)
    on conflict (user_id, day, tier) do nothing;
  end loop;
end;
$$;

-- As in 20261206090000_daily_lairs.sql, except where marked.
create or replace function private.army_json(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with s as (
    select * from private.camp_settings()
  ),
  rs as (
    select * from private.reclaim_settings()
  ),
  w as (
    select private.game_day(p_at, private.player_time_zone(p_user)) as day,
      private.building_level(p_user, 'watchtower') as tower
  ),
  sight as (
    select case when t.level > 0
      then coalesce((private.economy_rules() -> 'buildings' -> 'watchtower' -> 'levels' -> (t.level - 1) -> 'effects' ->> 'mistSightM')::numeric, 0)
      else 0 end + private.hero_bonus(p_user, 'sight_m') as m
    from (select private.building_level(p_user, 'watchtower') as level) t
  ),
  shown as (
    select c, w.tower,
      exists (select 1 from public.marches m where m.camp_id = c.id and m.fought_at is not null) as revealed,
      private.lair_possible(c, w.tower) as possible
    from public.mist_camps c, w, sight
    where c.user_id = p_user and c.day = w.day
      and (c.tier = 1 or c.scouted_at is not null or c.defeated_at is not null or c.distance_m <= sight.m
        or exists (select 1 from public.marches m where m.camp_id = c.id))
  )
  select jsonb_build_object(
    'camps', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', (x.c).id, 'tier', (x.c).tier, 'kind', (x.c).kind, 'name', (x.c).name, 'spotKind', (x.c).spot_kind,
          'spotSubtype', (x.c).spot_subtype,
          'lat', extensions.st_y((x.c).geom), 'lng', extensions.st_x((x.c).geom),
          'distanceM', (x.c).distance_m,
          'defense', case when x.revealed then (x.c).defense
            else (select max((p ->> 'defense')::numeric) from jsonb_array_elements(x.possible) p) end,
          'loot', case when x.revealed then (x.c).loot else (x.c).base_loot end,
          'possible', x.possible,
          'scenario', case when x.revealed then (x.c).scenario end,
          'defeated', (x.c).defeated_at is not null,
          'scouted', (x.c).scouted_at is not null,
          'targeted', exists (select 1 from public.marches m where m.camp_id = (x.c).id and m.returned_at is null),
          -- Renown: what the lair was placed with.
          'renown', (x.c).renown)
        order by (x.c).tier)
      from shown x), '[]'::jsonb),
    'march', (select private.march_json(m) from public.marches m where m.user_id = p_user
              order by m.departed_at desc, m.id desc limit 1),
    'away', coalesce((select m.units from public.marches m where m.user_id = p_user and m.returned_at is null), '{}'::jsonb),
    'rules', jsonb_build_object(
      'unitSpeedKmh', s.unit_speed_kmh, 'winLossScale', s.win_loss_scale, 'winLossMin', s.win_loss_min,
      'winLossMax', s.win_loss_max, 'defeatLoss', s.defeat_loss, 'neverLost', to_jsonb(s.never_lost),
      'leadRadiusM', greatest(s.lead_radius_m, private.hero_bonus(p_user, 'lead_radius_m')), 'leadBonus', s.lead_bonus,
      'attackBonus', private.hero_bonus(p_user, 'attack'), 'speedBonus', private.hero_bonus(p_user, 'speed'),
      'reclaimRadiusM', rs.radius_m, 'reclaimAttackPerCell', rs.attack_per_cell, 'reclaimLoss', rs.loss_share,
      'trapLoss', (select (e ->> 'trapLoss')::numeric
        from jsonb_array_elements((select ls.scenarios from private.lair_settings() ls)) e where e ->> 'id' = 'trap'),
      'lairIntel', (select ls.intel from private.lair_settings() ls),
      'watchtower', private.building_level(p_user, 'watchtower'),
      -- Renown: each point's growth, the cap, and the player's renown now for each tier (tomorrow's lairs).
      'renownStep', (select rn.step from private.renown_settings() rn),
      'renownMax', (select rn.max_renown from private.renown_settings() rn),
      'renown', jsonb_build_object('1', private.lair_renown_of(p_user, 1), '2', private.lair_renown_of(p_user, 2),
        '3', private.lair_renown_of(p_user, 3))))
  from s, rs
$$;

revoke all on function private.renown_settings(), private.lair_renown_after_fight(), private.lair_renown_of(uuid, int)
  from public, anon, authenticated;
