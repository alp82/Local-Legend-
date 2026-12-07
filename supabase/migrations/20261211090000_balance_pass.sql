-- Balance pass (docs/balance.md).
--
-- The economy sheet carries most of the pass (starting resources, Walls,
-- season pressure, the Gold Mine, the XP table, routine XP, and units' surge
-- power = their Defense). This migration changes what the sheet doesn't hold:
--
-- 1. The Keep draws the Mist again: 400 at Keep 1, ×1.55 a level.
-- 2. Lairs: smaller loot, Defense and loot compound with the Keep (×1.35 and
--    ×1.2 a level), crystal, gems and XP stay fixed, and in the founding week
--    the raiders' lair never hides a trap or a war host.
-- 3. Detours pay by length: a short one half, an expedition 2.5 times a long
--    one, and 50, 100 or 150 XP.
-- 4. Weekly distance goals pay their XP (10, 20 and 40 km in the sheet).
-- 5. The founding day allows 3 constructions, and Ruler level 15 brings the
--    sheet's second builder.

set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- 1. The Keep's draw on the weekly surge
-- ---------------------------------------------------------------------------

-- As in 20261115220000_surge_keep_draw.sql, except the Keep draw.
create or replace function private.surge_settings(
  out keep_draw numeric[],                 -- Balance pass: 400 × 1.55^(Keep level − 1), rounded to tens. Walls grow ×1.5, so the Keep slowly outgrows them.
  out first_surge_factor numeric,          -- Design document 7 and 16: a new player's first surge is at half pressure.
  out first_surge_min_days int,            -- Design document 16: joining less than 5 days before a Sunday moves the first surge to the next Sunday.
  out partly_held_share numeric,           -- Design document 7: partly held when defense is at least half the strength.
  out stand_firm_units text[],             -- Design document 11: Pikemen "stand firm"...
  out stand_firm_factor numeric,           -- ...and lose half as many when a surge breaks through.
  out rest_days_per_season int,            -- Design document 7: up to 14 Rest days a season.
  out auto_rest_after_days int,            -- Design document 7: Rest turns on by itself after 2 days with almost no walking.
  out almost_no_walking_km numeric,        -- PLACEHOLDER: a game day with less walking than this is "almost no walking".
  out home_radius_m float8,                -- Design document 5: home is a 150 m clearing.
  out road_weeks int,                      -- Design document 5: roads are walked in 3...
  out road_min_weeks int,                  -- ...of the last 4 weeks.
  out road_tile_ring int,                  -- Land within this many route tiles (zoom 19) of a road tile is road, so the whole 60 m strip counts.
  out season_epoch date                    -- PLACEHOLDER: the Monday season 1 starts. Seasons are rules.seasons.weeks long.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select
    array[400, 620, 960, 1490, 2310, 3580, 5550, 8600, 13330, 20660]::numeric[],
    0.5,
    5,
    0.5,
    array['pikeman'],
    0.5,
    14,
    2,
    0.5,
    150.0,
    4,
    3,
    1,
    date '2026-11-16'
$$;

-- ---------------------------------------------------------------------------
-- The founding day and week
-- ---------------------------------------------------------------------------

create function private.founding_settings(
  out builds int,          -- Constructions on the player's first game day (the founding day).
  out lair_days int,       -- For this many game days from signup...
  out lair_tiers int[],    -- ...lairs of these tiers...
  out lair_excluded text[] -- ...never hide these scenarios.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 3, 7, array[1], array['trap', 'warhost']
$$;

comment on function private.founding_settings() is
  'The founding day''s constructions and the founding week''s safe lairs: placeholders (docs/balance.md).';

-- ---------------------------------------------------------------------------
-- 2. Lairs
-- ---------------------------------------------------------------------------

-- As in 20261204090000_mist_camps.sql, except the tiers and the growth.
create or replace function private.camp_settings(
  out tiers jsonb,                 -- One camp a week per tier: kind, distance from home, Defense and loot at Keep 1.
  out keep_defense_growth numeric, -- Balance pass: Defense × (1 + this)^(Keep level − 1).
  out keep_loot_growth numeric,    -- Balance pass: gold, wood and stone × (1 + this)^(Keep level − 1). Crystal, gems and XP stay.
  out spot_kinds text[],           -- Detour spot kinds a camp can stand on.
  out min_apart_m numeric,         -- Camps of the same week stand at least this far apart.
  out unit_speed_kmh jsonb,        -- Marching speed by unit; an army marches at its slowest unit's.
  out win_loss_scale numeric,      -- A won fight loses this × (Defense ÷ Attack)² of each unit sent,
  out win_loss_min numeric,        --   at least this share
  out win_loss_max numeric,        --   and at most this share.
  out defeat_loss numeric,         -- A lost fight loses this share of each unit sent.
  out never_lost text[],           -- Units never lost in a fight (Archers: "From the walls").
  out lead_radius_m numeric,       -- Walking this close to the camp during the march leads the charge
  out lead_bonus numeric           --   for this much more Attack.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select
    '[{"tier": 1, "kind": "raiders", "minM": 300, "maxM": 900, "defense": 25,
       "loot": {"gold": 80, "wood": 2, "stone": 2, "crystal": 0, "gems": 0, "xp": 15}},
      {"tier": 2, "kind": "warband", "minM": 700, "maxM": 1600, "defense": 120,
       "loot": {"gold": 200, "wood": 4, "stone": 4, "crystal": 1, "gems": 0, "xp": 35}},
      {"tier": 3, "kind": "stronghold", "minM": 1200, "maxM": 2500, "defense": 350,
       "loot": {"gold": 500, "wood": 8, "stone": 8, "crystal": 2, "gems": 1, "xp": 80}}]'::jsonb,
    0.35, 0.2,
    array['place', 'park', 'square', 'path'],
    250,
    '{"pikeman": 4, "archer": 4, "knight": 8, "battlemage": 4, "angel": 12}'::jsonb,
    0.25, 0.03, 0.25, 0.35,
    array['archer'],
    100, 0.25
$$;

-- As in 20261206090000_daily_lairs.sql, except where marked.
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
  v_k := private.mercator_scale(extensions.st_y(v_home));
  v_keep := private.keep_level(p_user);
  -- Changed: the Keep compounds, like the Walls and building costs.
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

    -- New: in the founding week, the first tiers' lairs never hide a trap or a war host.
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

    v_base_defense := round((t ->> 'defense')::numeric * v_d);
    v_base_loot := jsonb_build_object(
      'gold', round((t -> 'loot' ->> 'gold')::numeric * v_l, -1),
      'wood', round((t -> 'loot' ->> 'wood')::numeric * v_l),
      'stone', round((t -> 'loot' ->> 'stone')::numeric * v_l),
      -- Changed: crystal, gems and XP don't grow with the Keep.
      'crystal', (t -> 'loot' ->> 'crystal')::numeric,
      'gems', (t -> 'loot' ->> 'gems')::numeric,
      'xp', (t -> 'loot' ->> 'xp')::numeric);

    insert into public.mist_camps (user_id, week, day, tier, kind, spot_id, spot_kind, spot_subtype, name, geom,
      distance_m, scenario, base_defense, base_loot, defense, loot, created_at)
    values (p_user, private.game_week(v_day), v_day, (t ->> 'tier')::int, t ->> 'kind', v_spot.id, v_spot.kind,
      v_spot.subtype, v_spot.name, v_spot.geom, round(v_spot.dist_m::numeric), v_scenario ->> 'id',
      v_base_defense, v_base_loot, round(v_base_defense * (v_scenario ->> 'defense')::numeric),
      private.lair_loot(v_base_loot, v_scenario), p_at)
    on conflict (user_id, day, tier) do nothing;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Detours pay by length
-- ---------------------------------------------------------------------------

-- What an offer of each length pays: loot times the sheet's reward (gold to
-- tens, the rest to whole units), gems for a gem offer, and XP. The sheet's
-- rewards are a long detour's; its 75 XP is about the average of a short and a
-- long one.
create function private.detour_band_rewards()
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $$
  select '{"short":      {"loot": 0.5, "gems": 1, "xp": 50},
           "long":       {"loot": 1,   "gems": 1, "xp": 100},
           "expedition": {"loot": 2.5, "gems": 2, "xp": 150}}'::jsonb
$$;

comment on function private.detour_band_rewards() is
  'Detour rewards by length (short, long, expedition): placeholders (docs/balance.md).';

-- An offer's reward, by kind (common, crystal, gem) and length.
create function private.detour_reward(p_kind text, p_band text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when p_kind = 'gem' then jsonb_build_object('gems', (q.b ->> 'gems')::numeric)
    else (select jsonb_object_agg(x.k,
            case when x.k = 'gold' then round(x.v::numeric * (q.b ->> 'loot')::numeric, -1)
                 else round(x.v::numeric * (q.b ->> 'loot')::numeric) end)
          from jsonb_each_text(q.r) as x (k, v))
    end
  from (select private.economy_rules() -> 'detours' -> 'rewards' -> p_kind as r,
               private.detour_band_rewards() -> p_band as b) q
$$;

-- As in 20261115230000_detour_short_factor.sql, except the reward and XP, by length.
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
      round(private.detour_added_m(m.off_m) / d.walk_speed_mps / 60)::int as added_min
    from measured m;

    v_tavern := private.building_level(p_user, 'tavern');
    v_gem := case when v_tavern > 0
      then (v_rules -> 'buildings' -> 'tavern' -> 'levels' -> (v_tavern - 1) -> 'effects' ->> 'gemOfferShare')::float8
      else (v_rules -> 'detours' ->> 'gemOfferShare')::float8 end;
    v_crystal := (v_rules -> 'detours' ->> 'crystalOfferShare')::float8;

    for v_slot in v_have + 1 .. v_target loop
      v_band := case
        when extract(isodow from v_day) in (6, 7) and v_slot = v_target then 'expedition'
        when v_slot % 2 = 1 then 'short'
        else 'long' end;
      v_bmin := (d.bands -> v_band ->> 'min')::int;
      v_bmax := (d.bands -> v_band ->> 'max')::int;

      select dc.* into c
      from detour_candidates dc
      where dc.added_min between v_bmin and v_bmax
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

-- ---------------------------------------------------------------------------
-- 4. Weekly distance goals
-- ---------------------------------------------------------------------------

alter table public.economy_ledger drop constraint economy_ledger_reason_check;
alter table public.economy_ledger add constraint economy_ledger_reason_check
  check (reason in ('start', 'keep_tax', 'walk', 'terrain', 'build', 'recruit', 'detour', 'surge', 'camp', 'scout',
                    'mine', 'mine_output', 'goal'));
create unique index economy_ledger_goal_once_idx on public.economy_ledger (user_id, ref) where reason = 'goal';

comment on column public.economy_ledger.ref is
  'walk: the batch id, or close:<session id>. keep_tax and mine_output: the last game day paid. terrain: the area. mine: the site id. goal: the week''s Monday and the goal''s km, as 2026-12-07:20.';

-- Km walked in the game week starting p_week: usual routes before the daily
-- cap, and new ground.
create function private.week_km(p_user uuid, p_week date)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(d.usual_km + d.new_ground_km), 0)
  from public.economy_days d
  where d.user_id = p_user and d.game_day >= p_week and d.game_day < p_week + 7
$$;

-- Pays each weekly goal reached, once: this week's, and last week's for walks
-- uploaded late. Returns how many were paid.
create function private.settle_weekly_goals(p_user uuid, p_at timestamptz)
returns int
language plpgsql
set search_path = ''
as $$
declare
  v_week date := private.game_week(private.game_day(p_at, private.player_time_zone(p_user)));
  w date;
  v_km numeric;
  g jsonb;
  v_paid int := 0;
begin
  perform 1 from public.player_economy e where e.user_id = p_user for update;
  foreach w in array array[v_week - 7, v_week] loop
    v_km := private.week_km(p_user, w);
    for g in select value from jsonb_array_elements(private.economy_rules() -> 'xp' -> 'weeklyGoals') loop
      continue when v_km < (g ->> 'km')::numeric;
      continue when exists (
        select 1 from public.economy_ledger l
        where l.user_id = p_user and l.reason = 'goal' and l.ref = w::text || ':' || (g ->> 'km'));
      perform private.credit(p_user, 'goal', w::text || ':' || (g ->> 'km'), 0, 0, 0, 0, 0, (g ->> 'xp')::numeric,
        jsonb_build_object('week', w, 'km', round(v_km, 3), 'goalKm', (g ->> 'km')::numeric));
      v_paid := v_paid + 1;
    end loop;
  end loop;
  return v_paid;
end;
$$;

comment on function private.settle_weekly_goals(uuid, timestamptz) is
  'Pays the XP of each weekly distance goal (rules.xp.weeklyGoals) reached this week or last week, once.';

-- As in 20261209090000_mines_produce.sql, except where marked.
create or replace function private.settle_keep_tax(p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v public.player_economy := private.ensure_economy(p_user);
  v_level int := private.keep_level(p_user);
  v_today date := private.game_day(p_at, v.time_zone);
  v_owed int;
  v_days int;
  v_per_day numeric;
begin
  -- The mines' daily output, and (new) the weekly distance goals.
  perform private.settle_mine_output(p_user, p_at);
  perform private.settle_weekly_goals(p_user, p_at);

  v_owed := case when v.keep_tax_paid_through is null then 1
                 else greatest(0, v_today - v.keep_tax_paid_through) end;
  v_days := least(v_owed, (select p.keep_tax_max_days from private.economy_placeholders() p));
  if v_days = 0 then
    return jsonb_build_object('days', 0, 'gold', 0);
  end if;
  v_per_day := (private.economy_rules() -> 'buildings' -> 'keep' -> 'levels' -> (v_level - 1) -> 'effects' ->> 'goldTaxPerDay')::numeric;
  v_per_day := round(v_per_day * (1 + private.hero_bonus(p_user, 'tax')));
  update public.player_economy set keep_tax_paid_through = v_today where user_id = p_user;
  perform private.credit(p_user, 'keep_tax', v_today::text, v_days * v_per_day, 0, 0, 0, 0, 0,
    jsonb_build_object('days', v_days, 'owedDays', v_owed, 'keepLevel', v_level, 'perDay', v_per_day));
  return jsonb_build_object('days', v_days, 'gold', v_days * v_per_day);
end;
$$;

-- As in 20261205090000_heroes.sql, plus the week's km and goals.
create or replace function private.economy_json(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'resources', jsonb_build_object(
      'gold', floor(e.gold), 'wood', floor(e.wood), 'stone', floor(e.stone),
      'crystal', floor(e.crystal), 'gems', floor(e.gems)),
    'tradeTickets', floor(e.trade_tickets),
    'rulerXp', floor(e.ruler_xp),
    'rulerLevel', private.ruler_level(e.ruler_xp),
    'timeZone', e.time_zone,
    'gameDay', private.game_day(p_at, e.time_zone),
    'keepTaxPaidThrough', e.keep_tax_paid_through,
    'today', jsonb_build_object(
      'usualKm', coalesce(d.usual_km, 0),
      'usualPaidKm', coalesce(d.usual_paid_km, 0),
      'usualCapKm', (private.economy_rules() -> 'walking' -> 'usualRoutes' ->> 'dailyCapKm')::numeric,
      'usualXp', coalesce(d.usual_xp, 0),
      'newGroundKm', coalesce(d.new_ground_km, 0),
      'newGroundXp', coalesce(d.new_ground_xp, 0)),
    'week', (select jsonb_build_object(
        'start', w.start, 'km', round(w.km, 3),
        'goals', (select jsonb_agg(jsonb_build_object('km', (g ->> 'km')::numeric, 'xp', (g ->> 'xp')::numeric,
                    'done', w.km >= (g ->> 'km')::numeric) order by (g ->> 'km')::numeric)
                  from jsonb_array_elements(private.economy_rules() -> 'xp' -> 'weeklyGoals') g))
      from (select x.start, private.week_km(p_user, x.start) as km
            from (select private.game_week(private.game_day(p_at, e.time_zone)) as start) x) w),
    'pendingTerrainKm', (select coalesce(sum(km), 0) from public.terrain_pending tp where tp.user_id = p_user),
    'ruler', private.ruler_json(p_user, p_at))
  from public.player_economy e
  left join public.economy_days d on d.user_id = e.user_id and d.game_day = private.game_day(p_at, e.time_zone)
  where e.user_id = p_user
$$;

-- ---------------------------------------------------------------------------
-- 5. Constructions a day
-- ---------------------------------------------------------------------------

-- Constructions allowed on a game day: the sheet's buildsPerDay, plus one from
-- the Ruler level of the second builder, and the founding day's on the day the
-- player signed up.
create function private.builds_per_day(p_user uuid, p_day date)
returns int
language sql
stable
set search_path = ''
as $$
  select greatest(
    (r.c ->> 'buildsPerDay')::int
      + case when private.ruler_level(e.ruler_xp) >= (r.c ->> 'secondBuilderRulerLevel')::int then 1 else 0 end,
    case when p_day = private.signup_day(p_user) then (select f.builds from private.founding_settings() f) else 0 end)
  from (select private.economy_rules() -> 'construction' as c) r
  left join public.player_economy e on e.user_id = p_user
$$;

comment on function private.builds_per_day(uuid, date) is
  'Constructions allowed on a game day: the sheet''s, a second builder from its Ruler level, and the founding day''s.';

-- As in 20261115170000_kingdom.sql, except the constructions a day, and foundingDay.
create or replace function private.kingdom_json(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with e as (
    select * from public.player_economy where user_id = p_user
  ),
  t as (
    select * from private.kingdom_today(p_user, p_at)
  ),
  s as (
    select * from private.kingdom_settings()
  ),
  builds as (
    select count(*)::int as n, max(a.game_day) as last_day
    from public.kingdom_actions a, t
    where a.user_id = p_user and a.kind = 'build' and a.game_day >= t.today
  ),
  per_day as (
    select private.builds_per_day(p_user, t.today) as n from t
  )
  select jsonb_build_object(
    'gameDay', t.today,
    'buildings', (select jsonb_object_agg(p, private.building_level(p_user, p)) from s, unnest(s.plots) p),
    'buildsToday', builds.n,
    'buildsPerDay', per_day.n,
    'foundingDay', coalesce(t.today = private.signup_day(p_user), false),
    'nextBuildAt', case when builds.n >= per_day.n
      then private.game_day_start(builds.last_day + 1, e.time_zone) end,
    'caps', private.treasury_caps(p_user),
    'garrison', (select coalesce(jsonb_object_agg(g.unit, g.count), '{}'::jsonb)
                 from public.player_garrison g where g.user_id = p_user),
    'recruits', (select jsonb_object_agg(u, private.recruit_pool(p_user, u, t.week)) from s, unnest(s.recruitable_units) u),
    'nextRecruitsAt', private.game_day_start(t.week + 7, e.time_zone))
  from e, t, builds, per_day
$$;

-- As in 20261205090000_heroes.sql, except the daily limit.
create or replace function private.build(p_user uuid, p_building text, p_level int, p_request_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_rules jsonb := private.economy_rules();
  v_def jsonb := v_rules -> 'buildings' -> p_building;
  v public.player_economy;
  v_prior jsonb;
  t record;
  v_current int;
  v_target int;
  v_lvl jsonb;
  v_cost jsonb;
  v_ruler int;
  v_need_ruler int;
  v_keep int;
  v_builds int;
  v_last_day date;
  v_missing jsonb;
  v_xp numeric;
  v_result jsonb;
begin
  if p_request_id is null then
    raise exception 'request id is required' using errcode = '22023';
  end if;
  if v_def is null or not p_building = any ((private.kingdom_settings()).plots) then
    raise exception 'unknown building %', p_building using errcode = '22023';
  end if;

  v := private.ensure_economy(p_user);
  select a.result into v_prior from public.kingdom_actions a where a.user_id = p_user and a.request_id = p_request_id;
  if found then
    return v_prior || jsonb_build_object('duplicate', true);
  end if;

  -- Pay missed Keep tax first, at the Keep level those days had.
  perform private.settle_keep_tax(p_user, p_at);
  select * into v from public.player_economy where user_id = p_user;

  v_current := private.building_level(p_user, p_building);
  v_target := v_current + 1;
  if p_level is not null and p_level <> v_target then
    return jsonb_build_object('ok', false,
      'reason', case when p_level <= v_current then 'already_built' else 'not_next_level' end,
      'building', p_building, 'level', v_current);
  end if;
  if v_target > (v_def ->> 'maxLevel')::int then
    return jsonb_build_object('ok', false, 'reason', 'max_level', 'building', p_building, 'level', v_current);
  end if;

  v_lvl := v_def -> 'levels' -> (v_target - 1);
  v_cost := private.hero_cost(p_user, v_lvl -> 'cost');
  v_ruler := private.ruler_level(v.ruler_xp);
  v_need_ruler := greatest((v_def ->> 'unlockRulerLevel')::int, (v_lvl ->> 'requiredRulerLevel')::int);
  if v_ruler < v_need_ruler then
    return jsonb_build_object('ok', false, 'reason', 'ruler_level', 'building', p_building, 'level', v_target,
      'required', v_need_ruler, 'current', v_ruler);
  end if;
  v_keep := private.keep_level(p_user);
  if v_lvl ->> 'requiredKeepLevel' is not null and v_keep < (v_lvl ->> 'requiredKeepLevel')::int then
    return jsonb_build_object('ok', false, 'reason', 'keep_level', 'building', p_building, 'level', v_target,
      'required', (v_lvl ->> 'requiredKeepLevel')::int, 'current', v_keep);
  end if;

  select * into t from private.kingdom_today(p_user, p_at);
  select count(*), max(a.game_day) into v_builds, v_last_day
  from public.kingdom_actions a
  where a.user_id = p_user and a.kind = 'build' and a.game_day >= t.today;
  -- Changed: the founding day and the second builder.
  if v_builds >= private.builds_per_day(p_user, t.today) then
    return jsonb_build_object('ok', false, 'reason', 'daily_limit', 'building', p_building, 'level', v_target,
      'nextBuildAt', private.game_day_start(v_last_day + 1, v.time_zone));
  end if;

  v_missing := private.missing(v, v_cost);
  if v_missing is not null then
    return jsonb_build_object('ok', false, 'reason', 'not_enough', 'building', p_building, 'level', v_target,
      'missing', v_missing);
  end if;

  v_xp := (v_lvl ->> 'constructionXp')::numeric;
  perform private.credit(p_user, 'build', p_request_id::text,
    -(v_cost ->> 'gold')::numeric, -(v_cost ->> 'wood')::numeric, -(v_cost ->> 'stone')::numeric,
    -(v_cost ->> 'crystal')::numeric, -(v_cost ->> 'gems')::numeric, v_xp,
    jsonb_build_object('building', p_building, 'level', v_target));

  insert into public.player_buildings as b (user_id, building, level, updated_at)
  values (p_user, p_building, v_target, p_at)
  on conflict (user_id, building) do update set level = excluded.level, updated_at = excluded.updated_at;

  v_result := jsonb_build_object('ok', true, 'duplicate', false, 'building', p_building, 'level', v_target,
    'cost', v_cost, 'xp', v_xp,
    'rulerLevel', private.ruler_level(v.ruler_xp + v_xp),
    'levelUp', private.ruler_level(v.ruler_xp + v_xp) > v_ruler);

  insert into public.kingdom_actions (user_id, request_id, kind, game_day, building, level, result, created_at)
  values (p_user, p_request_id, 'build', t.today, p_building, v_target, v_result, p_at);

  return v_result;
end;
$$;

revoke all on all functions in schema private from public, anon, authenticated;
