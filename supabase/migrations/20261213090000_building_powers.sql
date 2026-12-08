-- What the late buildings do (docs/kingdom.md#trading, #spells, #beacons).
--
-- 1. The Trading Post trades with the game: each trade uses a trade ticket.
--    It gives free tickets every game week (2 to 4 by level), on top of the
--    one for each surge held. Rates come from the sheet's trading table; the
--    weekly limits on crystal and gems bought hold.
-- 2. The Mage Guild casts the sheet's five spells, one more per level:
--    Lure pulls one of today's detour offers up to 300 m closer to the route
--    (once a day), Scry shows the sites inside a 500 m patch of Mist for a
--    week, Ward keeps a district (1 km) out of surges for 7 days, Rally adds
--    the sheet's rallyBonus (25%) to the Attack of the next army sent, and
--    Far Sight makes tomorrow's detour offers tonight and shows them.
-- 3. The Order of the Dawn raises beacons at places the player has walked in
--    the last week. Land inside a beacon that was visited during a surge's
--    week doesn't count in that surge and can't be lost. So for a Ward.
-- 4. The Cartographers' Guild widens the walking strip (walkingStripM).
--
-- Bike rides (the Stable) need the phone's motion sensors to tell a bike from
-- a car in traffic, which needs a new app build; they come later.

set lock_timeout = '3s';

alter table public.economy_ledger drop constraint economy_ledger_reason_check;
alter table public.economy_ledger add constraint economy_ledger_reason_check
  check (reason in ('start', 'keep_tax', 'walk', 'terrain', 'build', 'recruit', 'detour', 'surge', 'camp', 'scout',
                    'mine', 'mine_output', 'goal', 'tickets', 'trade', 'spell'));
create unique index economy_ledger_tickets_once_idx on public.economy_ledger (user_id, ref) where reason = 'tickets';
comment on column public.economy_ledger.ref is
  'walk: the batch id, or close:<session id>. keep_tax and mine_output: the last game day paid. terrain: the area. mine: the site id. tickets: the game week. build, recruit, trade, spell: the request id.';

-- ---------------------------------------------------------------------------
-- 1. Trading
-- ---------------------------------------------------------------------------

create table public.trades (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null,
  week date not null,
  kind text not null,
  crystal_bought int not null default 0,
  gems_bought int not null default 0,
  result jsonb not null,
  created_at timestamptz not null default now(),
  unique (user_id, request_id)
);

comment on table public.trades is
  'Trades with the game at the Trading Post, one row per request id. crystal_bought and gems_bought count toward the weekly limits.';

create index trades_user_week_idx on public.trades (user_id, week);

-- The trades the Trading Post offers.
create function private.trade_kinds()
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select array['buy_crystal', 'buy_gem', 'swap_wood', 'swap_stone', 'sell_wood', 'sell_stone', 'sell_crystal', 'sell_gem']
$$;

-- What a trade takes and gives at a Trading Post level, from the sheet's
-- trading table: {give: {resource: n}, get: {resource: n}}. swap_wood gives
-- wood for stone; sell_wood sells 20 wood.
create function private.trade_terms(p_kind text, p_level int)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case p_kind
    when 'buy_crystal' then jsonb_build_object('give', jsonb_build_object('gold', t -> 'buy3CrystalGold'), 'get', jsonb_build_object('crystal', 3))
    when 'buy_gem' then jsonb_build_object('give', jsonb_build_object('gold', t -> 'buy1GemGold'), 'get', jsonb_build_object('gems', 1))
    when 'swap_wood' then jsonb_build_object('give', jsonb_build_object('wood', t -> 'swapGive'), 'get', jsonb_build_object('stone', t -> 'swapGet'))
    when 'swap_stone' then jsonb_build_object('give', jsonb_build_object('stone', t -> 'swapGive'), 'get', jsonb_build_object('wood', t -> 'swapGet'))
    when 'sell_wood' then jsonb_build_object('give', jsonb_build_object('wood', 20), 'get', jsonb_build_object('gold', t -> 'sell20MaterialGold'))
    when 'sell_stone' then jsonb_build_object('give', jsonb_build_object('stone', 20), 'get', jsonb_build_object('gold', t -> 'sell20MaterialGold'))
    when 'sell_crystal' then jsonb_build_object('give', jsonb_build_object('crystal', 1), 'get', jsonb_build_object('gold', t -> 'sell1CrystalGold'))
    when 'sell_gem' then jsonb_build_object('give', jsonb_build_object('gems', 1), 'get', jsonb_build_object('gold', t -> 'sell1GemGold'))
  end
  from (select private.economy_rules() -> 'trading' -> 'levels' -> (p_level - 1) as t) x
  where t is not null
$$;

-- The Trading Post's free tickets for the current game week, once a week.
-- Returns the tickets paid.
create function private.settle_trade_tickets(p_user uuid, p_at timestamptz)
returns int
language plpgsql
set search_path = ''
as $$
declare
  v public.player_economy := private.ensure_economy(p_user);
  v_level int := private.building_level(p_user, 'tradingPost');
  v_week date;
  v_n int;
  v_rows int;
begin
  if v_level < 1 then
    return 0;
  end if;
  v_week := private.game_week(private.game_day(p_at, v.time_zone));
  v_n := (private.economy_rules() -> 'trading' -> 'levels' -> (v_level - 1) ->> 'freeTicketsPerWeek')::int;
  insert into public.economy_ledger (user_id, reason, ref, tickets, details)
  values (p_user, 'tickets', v_week::text, v_n, jsonb_build_object('tradingPostLevel', v_level))
  on conflict (user_id, ref) where reason = 'tickets' do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return 0;
  end if;
  update public.player_economy set trade_tickets = trade_tickets + v_n where user_id = p_user;
  return v_n;
end;
$$;

-- As in 20261212090000_all_buildings.sql, except the Trading Post's weekly tickets.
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
  v_grail numeric;
begin
  -- The mines' daily output, the weekly distance goals, and (new) the weekly trade tickets.
  perform private.settle_mine_output(p_user, p_at);
  perform private.settle_weekly_goals(p_user, p_at);
  perform private.settle_trade_tickets(p_user, p_at);

  v_owed := case when v.keep_tax_paid_through is null then 1
                 else greatest(0, v_today - v.keep_tax_paid_through) end;
  v_days := least(v_owed, (select p.keep_tax_max_days from private.economy_placeholders() p));
  if v_days = 0 then
    return jsonb_build_object('days', 0, 'gold', 0);
  end if;
  v_per_day := (private.economy_rules() -> 'buildings' -> 'keep' -> 'levels' -> (v_level - 1) -> 'effects' ->> 'goldTaxPerDay')::numeric;
  v_per_day := round(v_per_day * (1 + private.hero_bonus(p_user, 'tax')));
  v_grail := case when private.has_grail(p_user) then (select g.gold_per_day from private.grail_settings() g) else 0 end;
  v_per_day := v_per_day + v_grail;
  update public.player_economy set keep_tax_paid_through = v_today where user_id = p_user;
  perform private.credit(p_user, 'keep_tax', v_today::text, v_days * v_per_day, 0, 0, 0, 0, 0,
    jsonb_build_object('days', v_days, 'owedDays', v_owed, 'keepLevel', v_level, 'perDay', v_per_day)
      || case when v_grail > 0 then jsonb_build_object('grailPerDay', v_grail) else '{}'::jsonb end);
  return jsonb_build_object('days', v_days, 'gold', v_days * v_per_day);
end;
$$;

-- One trade with the game: uses a ticket, takes and gives at the Trading
-- Post's level. Keyed by the app's request id.
create function private.trade(p_user uuid, p_kind text, p_request_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v public.player_economy;
  v_prior jsonb;
  v_level int;
  v_t jsonb;
  v_terms jsonb;
  v_give jsonb;
  v_get jsonb;
  v_week date;
  v_crystal int;
  v_gems int;
  v_missing jsonb;
  v_amount numeric;
  v_capped jsonb;
  v_result jsonb;
begin
  if p_request_id is null then
    raise exception 'request id is required' using errcode = '22023';
  end if;
  if p_kind is null or not p_kind = any (private.trade_kinds()) then
    raise exception 'unknown trade %', p_kind using errcode = '22023';
  end if;
  v := private.ensure_economy(p_user);
  select t.result into v_prior from public.trades t where t.user_id = p_user and t.request_id = p_request_id;
  if found then
    return v_prior || jsonb_build_object('duplicate', true);
  end if;

  -- This week's free tickets first.
  perform private.settle_keep_tax(p_user, p_at);
  select * into v from public.player_economy where user_id = p_user for update;

  v_level := private.building_level(p_user, 'tradingPost');
  if v_level < 1 then
    return jsonb_build_object('ok', false, 'reason', 'needs_building', 'kind', p_kind);
  end if;
  if v.trade_tickets < 1 then
    return jsonb_build_object('ok', false, 'reason', 'no_tickets', 'kind', p_kind);
  end if;

  v_t := private.economy_rules() -> 'trading' -> 'levels' -> (v_level - 1);
  v_terms := private.trade_terms(p_kind, v_level);
  v_give := v_terms -> 'give';
  v_get := v_terms -> 'get';
  v_week := private.game_week(private.game_day(p_at, v.time_zone));
  select coalesce(sum(t.crystal_bought), 0), coalesce(sum(t.gems_bought), 0) into v_crystal, v_gems
  from public.trades t where t.user_id = p_user and t.week = v_week;
  if p_kind = 'buy_crystal' and v_crystal + 3 > (v_t ->> 'weeklyCrystalLimit')::int then
    return jsonb_build_object('ok', false, 'reason', 'weekly_limit', 'kind', p_kind,
      'left', greatest(0, (v_t ->> 'weeklyCrystalLimit')::int - v_crystal));
  end if;
  if p_kind = 'buy_gem' and v_gems + 1 > (v_t ->> 'weeklyGemLimit')::int then
    return jsonb_build_object('ok', false, 'reason', 'weekly_limit', 'kind', p_kind,
      'left', greatest(0, (v_t ->> 'weeklyGemLimit')::int - v_gems));
  end if;

  v_missing := private.missing(v, v_give);
  if v_missing is not null then
    return jsonb_build_object('ok', false, 'reason', 'not_enough', 'kind', p_kind, 'missing', v_missing);
  end if;

  perform private.credit(p_user, 'trade', p_request_id::text,
    coalesce((v_get ->> 'gold')::numeric, 0) - coalesce((v_give ->> 'gold')::numeric, 0),
    coalesce((v_get ->> 'wood')::numeric, 0) - coalesce((v_give ->> 'wood')::numeric, 0),
    coalesce((v_get ->> 'stone')::numeric, 0) - coalesce((v_give ->> 'stone')::numeric, 0),
    coalesce((v_get ->> 'crystal')::numeric, 0) - coalesce((v_give ->> 'crystal')::numeric, 0),
    coalesce((v_get ->> 'gems')::numeric, 0) - coalesce((v_give ->> 'gems')::numeric, 0),
    0, jsonb_build_object('kind', p_kind, 'level', v_level, 'give', v_give, 'get', v_get));
  update public.player_economy set trade_tickets = trade_tickets - 1 where user_id = p_user;
  update public.economy_ledger set tickets = -1
  where user_id = p_user and reason = 'trade' and ref = p_request_id::text
  returning details -> 'capped' into v_capped;

  v_result := jsonb_build_object('ok', true, 'duplicate', false, 'kind', p_kind, 'give', v_give, 'get', v_get,
    'capped', v_capped, 'tickets', floor(v.trade_tickets - 1));
  insert into public.trades (user_id, request_id, week, kind, crystal_bought, gems_bought, result, created_at)
  values (p_user, p_request_id, v_week, p_kind,
    case when p_kind = 'buy_crystal' then 3 else 0 end, case when p_kind = 'buy_gem' then 1 else 0 end, v_result, p_at);
  return v_result;
end;
$$;

comment on function private.trade(uuid, text, uuid, timestamptz) is
  'One trade with the game at the Trading Post: a ticket, the sheet''s rates at its level, the weekly limits on crystal and gems bought.';

-- ---------------------------------------------------------------------------
-- 2. Spells
-- ---------------------------------------------------------------------------

-- What the sheet's spells say in words, as numbers.
create function private.spell_settings(
  out lure_pull_m float8,    -- Lure: "up to 300 m closer to your route".
  out lure_min_off_m float8, -- Placeholder: a lured offer stays at least this far off the route, or where it was if closer.
  out scry_radius_m float8,  -- Scry: "a 500 m patch". Placeholder: a radius of 500 m.
  out scry_days int,         -- Placeholder: what Scry shows stays shown for a week.
  out ward_radius_m float8,  -- Placeholder: Ward's "district" is 1 km around the point.
  out ward_days int          -- Ward: "for 7 days".
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 300, 30, 500, 7, 1000, 7
$$;

create table public.spell_casts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null,
  spell text not null check (spell in ('lure', 'scry', 'ward', 'rally', 'farSight')),
  game_day date not null,
  geom extensions.geometry(point, 4326) null,
  radius_m float8 null,
  until timestamptz null,
  result jsonb not null,
  cast_at timestamptz not null,
  used_at timestamptz null,
  unique (user_id, request_id)
);

comment on table public.spell_casts is
  'Spells cast, one row per request id. Scry and Ward: the point, radius, and until when. Rally: used_at is when an army set out with it.';

create index spell_casts_user_idx on public.spell_casts (user_id, spell, cast_at);
create index spell_casts_geom_idx on public.spell_casts using gist (geom);

-- Casts a spell the Mage Guild knows, for its cost in the sheet. p_lat and
-- p_lng: Scry's and Ward's point. p_offer: the detour offer Lure pulls.
create function private.cast_spell(
  p_user uuid, p_spell text, p_request_id uuid, p_at timestamptz,
  p_lat float8 default null, p_lng float8 default null, p_offer bigint default null
)
returns jsonb
language plpgsql
set search_path = ''
set client_min_messages = warning
as $$
declare
  v_def jsonb := private.economy_rules() -> 'spells' -> p_spell;
  s record;
  v public.player_economy;
  v_prior jsonb;
  v_guild int;
  v_today date;
  v_cost jsonb;
  v_missing jsonb;
  v_geom extensions.geometry;
  v_radius float8;
  v_until timestamptz;
  o public.detour_offers;
  v_off float8;
  v_added float8;
  v_extra jsonb := '{}'::jsonb;
  v_result jsonb;
begin
  if p_request_id is null then
    raise exception 'request id is required' using errcode = '22023';
  end if;
  if v_def is null then
    raise exception 'unknown spell %', p_spell using errcode = '22023';
  end if;
  select * into s from private.spell_settings();
  v := private.ensure_economy(p_user);
  select c.result into v_prior from public.spell_casts c where c.user_id = p_user and c.request_id = p_request_id;
  if found then
    return v_prior || jsonb_build_object('duplicate', true);
  end if;

  perform private.settle_keep_tax(p_user, p_at);
  select * into v from public.player_economy where user_id = p_user for update;
  v_today := private.game_day(p_at, v.time_zone);

  v_guild := private.building_level(p_user, 'mageGuild');
  if v_guild < (v_def ->> 'mageGuildLevel')::int then
    return jsonb_build_object('ok', false, 'reason', 'needs_building', 'spell', p_spell,
      'required', (v_def ->> 'mageGuildLevel')::int);
  end if;

  if p_spell in ('scry', 'ward') then
    if p_lat is null or p_lng is null or p_lat not between -85 and 85 or p_lng not between -180 and 180 then
      raise exception '% needs a point', p_spell using errcode = '22023';
    end if;
    v_geom := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326);
    v_radius := case p_spell when 'scry' then s.scry_radius_m else s.ward_radius_m end;
    v_until := p_at + make_interval(days => case p_spell when 'scry' then s.scry_days else s.ward_days end);
  elsif p_spell = 'lure' then
    if exists (select 1 from public.spell_casts c where c.user_id = p_user and c.spell = 'lure' and c.game_day = v_today) then
      return jsonb_build_object('ok', false, 'reason', 'once_a_day', 'spell', p_spell);
    end if;
    select * into o from public.detour_offers d
    where d.id = p_offer and d.user_id = p_user and d.collected_at is null and d.valid_until > p_at
    for update;
    if o.id is null then
      return jsonb_build_object('ok', false, 'reason', 'no_offer', 'spell', p_spell);
    end if;
    v_off := greatest(o.off_route_m::float8 - s.lure_pull_m, least(o.off_route_m::float8, s.lure_min_off_m));
    if v_off >= o.off_route_m::float8 then
      return jsonb_build_object('ok', false, 'reason', 'already_close', 'spell', p_spell);
    end if;
  elsif p_spell = 'rally' then
    if exists (select 1 from public.spell_casts c where c.user_id = p_user and c.spell = 'rally' and c.used_at is null) then
      return jsonb_build_object('ok', false, 'reason', 'already_ready', 'spell', p_spell);
    end if;
  elsif p_spell = 'farSight' then
    if exists (select 1 from public.spell_casts c where c.user_id = p_user and c.spell = 'farSight' and c.game_day = v_today) then
      return jsonb_build_object('ok', false, 'reason', 'once_a_day', 'spell', p_spell);
    end if;
  end if;

  v_cost := v_def -> 'cost';
  v_missing := private.missing(v, v_cost);
  if v_missing is not null then
    return jsonb_build_object('ok', false, 'reason', 'not_enough', 'spell', p_spell, 'missing', v_missing);
  end if;
  perform private.credit(p_user, 'spell', p_request_id::text,
    -coalesce((v_cost ->> 'gold')::numeric, 0), -coalesce((v_cost ->> 'wood')::numeric, 0),
    -coalesce((v_cost ->> 'stone')::numeric, 0), -coalesce((v_cost ->> 'crystal')::numeric, 0),
    -coalesce((v_cost ->> 'gems')::numeric, 0), 0, jsonb_build_object('spell', p_spell));

  if p_spell = 'lure' then
    -- Along the straight line from the route's anchor to the offer.
    v_added := private.detour_added_m(v_off);
    update public.detour_offers d
    set geom = extensions.st_lineinterpolatepoint(extensions.st_makeline(o.anchor, o.geom), v_off / o.off_route_m::float8),
      off_route_m = round(v_off::numeric, 1),
      added_m = round(v_added::numeric, 1),
      added_min = round(v_added / (select r.walk_speed_mps from private.detour_rules() r) / 60)::int
    where d.id = o.id
    returning jsonb_build_object('offerId', d.id, 'offRouteM', d.off_route_m, 'addedMin', d.added_min,
      'lat', extensions.st_y(d.geom), 'lng', extensions.st_x(d.geom)) into v_extra;
  elsif p_spell = 'farSight' then
    -- Tomorrow's offers, made now; tomorrow keeps them.
    perform private.generate_detour_offers(p_user, private.game_day_start(v_today + 1, v.time_zone) + interval '1 second');
    -- generate_detour_offers never goes back a day once one is recorded, so
    -- tomorrow's record goes until tomorrow: today's offers stay today's.
    delete from public.detour_days x where x.user_id = p_user and x.game_day = v_today + 1;
    v_extra := jsonb_build_object('gameDay', v_today + 1, 'offers', private.detour_offers_json(p_user, v_today + 1));
  end if;

  v_result := jsonb_build_object('ok', true, 'duplicate', false, 'spell', p_spell, 'cost', v_cost,
    'until', v_until, 'radiusM', v_radius) || v_extra;
  insert into public.spell_casts (user_id, request_id, spell, game_day, geom, radius_m, until, result, cast_at)
  values (p_user, p_request_id, p_spell, v_today, v_geom, v_radius, v_until, v_result, p_at);
  return v_result;
end;
$$;

comment on function private.cast_spell(uuid, text, uuid, timestamptz, float8, float8, bigint) is
  'Casts one of the Mage Guild''s spells: Lure, Scry, Ward, Rally or Far Sight. See the top of 20261213090000_building_powers.sql.';

-- Rally: the next army sent (to a lair or to reclaim land) marches with its bonus.
create function private.rally_on_march()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_id bigint;
begin
  select c.id into v_id from public.spell_casts c
  where c.user_id = new.user_id and c.spell = 'rally' and c.used_at is null
  order by c.cast_at limit 1
  for update;
  if v_id is not null then
    new.attack := round(new.attack * (1 + (private.economy_rules() -> 'seasons' ->> 'rallyBonus')::numeric), 2);
    update public.spell_casts set used_at = new.departed_at where id = v_id;
  end if;
  return new;
end;
$$;

create trigger rally_on_march
before insert on public.marches
for each row
execute function private.rally_on_march();

-- ---------------------------------------------------------------------------
-- 3. Beacons
-- ---------------------------------------------------------------------------

create table public.player_beacons (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null,
  geom extensions.geometry(point, 4326) not null,
  placed_at timestamptz not null,
  unique (user_id, request_id)
);

comment on table public.player_beacons is
  'The Order of the Dawn''s beacons. Land within the Order''s beacon radius doesn''t count in a surge, if the player walked there that week.';

-- How many beacons the Order of the Dawn allows, and their radius.
create function private.beacon_reach(p_user uuid, out slots int, out radius_m float8)
language sql
stable
set search_path = ''
as $$
  select coalesce((e ->> 'beacons')::int, 0), coalesce((e ->> 'beaconRadiusM')::float8, 0)
  from (select private.building_level(p_user, 'orderOfTheDawn') as l) x
  left join lateral (
    select private.economy_rules() -> 'buildings' -> 'orderOfTheDawn' -> 'levels' -> (x.l - 1) -> 'effects' as e
  ) r on x.l > 0
$$;

-- Whether the player walked within p_radius_m of p_geom on a game day in
-- [p_from, p_to): a route tile (about 47 m) of theirs that close.
create function private.visited_near(p_user uuid, p_geom extensions.geometry, p_radius_m float8, p_from date, p_to date)
returns boolean
language sql
stable
set search_path = ''
as $$
  with k as (
    select private.cell_size_3857() * (2 ^ (c.cell_zoom - d.route_zoom)) as ts, (2 ^ d.route_zoom)::bigint as rn,
      20037508.342789244 as h
    from private.claim_rules() c, private.detour_rules() d
  ),
  p as (
    select extensions.st_x(g) as px, extensions.st_y(g) as py,
      p_radius_m * cosh(extensions.st_y(g) / 6378137.0) as pr
    from (select extensions.st_transform(p_geom, 3857) as g) q
  )
  select exists (
    select 1 from public.route_tiles r, k, p
    where r.user_id = p_user and r.game_day >= p_from and r.game_day < p_to
      and (-k.h + (r.tile / k.rn + 0.5) * k.ts - p.px) ^ 2 + (k.h - (r.tile % k.rn + 0.5) * k.ts - p.py) ^ 2
          <= (p.pr + 0.71 * k.ts) ^ 2)
$$;

-- Raises a beacon at a point the player walked near in the last 7 game days.
create function private.place_beacon(p_user uuid, p_lat float8, p_lng float8, p_request_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v public.player_economy := private.ensure_economy(p_user);
  v_prior jsonb;
  b record;
  v_geom extensions.geometry;
  v_today date;
  v_id bigint;
begin
  if p_request_id is null then
    raise exception 'request id is required' using errcode = '22023';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -85 and 85 or p_lng not between -180 and 180 then
    raise exception 'a beacon needs a point' using errcode = '22023';
  end if;
  select jsonb_build_object('ok', true, 'duplicate', true, 'beaconId', pb.id) into v_prior
  from public.player_beacons pb where pb.user_id = p_user and pb.request_id = p_request_id;
  if v_prior is not null then
    return v_prior;
  end if;
  select * into b from private.beacon_reach(p_user);
  if b.slots < 1 then
    return jsonb_build_object('ok', false, 'reason', 'needs_building');
  end if;
  perform 1 from public.player_economy where user_id = p_user for update;
  if (select count(*) from public.player_beacons pb where pb.user_id = p_user) >= b.slots then
    return jsonb_build_object('ok', false, 'reason', 'all_placed', 'slots', b.slots);
  end if;
  v_geom := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326);
  v_today := private.game_day(p_at, v.time_zone);
  if not private.visited_near(p_user, v_geom, b.radius_m, v_today - 6, v_today + 1) then
    return jsonb_build_object('ok', false, 'reason', 'not_visited', 'radiusM', b.radius_m);
  end if;
  insert into public.player_beacons (user_id, request_id, geom, placed_at)
  values (p_user, p_request_id, v_geom, p_at)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'duplicate', false, 'beaconId', v_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The surge: beacons and Wards protect land. Scry shows sites.
-- ---------------------------------------------------------------------------

-- As in 20261205090000_heroes.sql, except land inside a beacon visited that
-- week, or inside a Ward, is 'protected': it doesn't count in the surge and
-- can't be lost.
create or replace function private.surge_land(p_user uuid, p_week date, p_due_at timestamptz)
returns table (cell bigint, kind text, last_visit date, faded boolean, km numeric, first_claimed_at timestamptz)
language sql
stable
set search_path = ''
as $$
  with s as (
    select * from private.surge_settings()
  ),
  k as (
    select private.cell_size_3857() as cs,
      20037508.342789244 as h,
      (2 ^ c.cell_zoom)::bigint as n,
      (2 ^ d.route_zoom)::bigint as rn,
      (2 ^ (c.cell_zoom - d.route_zoom))::bigint as f,
      c.claim_radius_m + private.hero_bonus(p_user, 'strip_m') as radius,
      private.player_time_zone(p_user) as tz,
      (private.economy_rules() -> 'mist' -> 'fadedLand' ->> 'afterDays')::int as fade_days
    from private.claim_rules() c, private.detour_rules() d
  ),
  home as (
    select hc.c as cell
    from k, s,
      lateral (select private.home_cell(p_user) as cell) hm,
      lateral private.cells_near(
        extensions.st_point(-k.h + (hm.cell / k.n + 0.5) * k.cs, k.h - (hm.cell % k.n + 0.5) * k.cs, 3857),
        s.home_radius_m) as hc (c)
    where hm.cell is not null
  ),
  road_tiles as (
    select r.tile
    from public.route_tiles r, s
    where r.user_id = p_user and r.game_day >= p_week - 7 * (s.road_weeks - 1) and r.game_day < p_week + 7
    group by r.tile, s.road_min_weeks
    having count(distinct private.game_week(r.game_day)) >= s.road_min_weeks
  ),
  road_area as (
    select distinct (t.tile / k.rn + dx) * k.rn + (t.tile % k.rn + dy) as tile
    from road_tiles t, k, s,
      generate_series(-s.road_tile_ring, s.road_tile_ring) dx,
      generate_series(-s.road_tile_ring, s.road_tile_ring) dy
  ),
  visit_area as (
    select (v.tile / k.rn + dx) * k.rn + (v.tile % k.rn + dy) as tile, max(v.last_day) as last_day
    from (
      select r.tile, max(r.game_day) as last_day
      from public.route_tiles r
      where r.user_id = p_user and r.game_day < p_week + 7
      group by r.tile
    ) v, k, s,
      generate_series(-s.road_tile_ring, s.road_tile_ring) dx,
      generate_series(-s.road_tile_ring, s.road_tile_ring) dy
    group by 1
  ),
  -- New: beacons visited this week and Wards in force when the surge is due, in EPSG:3857.
  zones as (
    select extensions.st_x(z.g) as zx, extensions.st_y(z.g) as zy, z.r * cosh(extensions.st_y(z.g) / 6378137.0) as zr
    from (
      select extensions.st_transform(b.geom, 3857) as g, br.radius_m as r
      from public.player_beacons b, private.beacon_reach(p_user) br
      where b.user_id = p_user and b.placed_at < p_due_at and br.radius_m > 0
        and private.visited_near(p_user, b.geom, br.radius_m, p_week, p_week + 7)
      union all
      select extensions.st_transform(w.geom, 3857), w.radius_m
      from public.spell_casts w
      where w.user_id = p_user and w.spell = 'ward' and w.cast_at <= p_due_at and w.until >= p_due_at
    ) z
  ),
  cells as (
    select c.cell, c.first_claimed_at,
      -k.h + ((c.cell / k.n) + 0.5) * k.cs as cx,
      k.h - ((c.cell % k.n) + 0.5) * k.cs as cy,
      ((c.cell / k.n) / k.f) * k.rn + (c.cell % k.n) / k.f as tile,
      private.game_day(c.first_claimed_at, k.tz) as claimed_day,
      round(((k.cs / cosh((k.h - ((c.cell % k.n) + 0.5) * k.cs) / 6378137.0)) ^ 2
        / (2 * k.radius) / 1000)::numeric, 6) as km
    from public.claimed_cells c, k
    where c.user_id = p_user and c.first_claimed_at < p_due_at
  )
  select c.cell,
    case when hm.cell is not null then 'home'
         when ra.tile is not null then 'road'
         -- New: inside a beacon or a Ward.
         when exists (select 1 from zones z where (c.cx - z.zx) ^ 2 + (c.cy - z.zy) ^ 2 <= z.zr ^ 2) then 'protected'
         else 'frontier' end,
    greatest(c.claimed_day, va.last_day),
    (p_week + 6) - greatest(c.claimed_day, va.last_day) >= k.fade_days,
    c.km,
    c.first_claimed_at
  from cells c
  cross join k
  left join home hm on hm.cell = c.cell
  left join road_area ra on ra.tile = c.tile
  left join visit_area va on va.tile = c.tile
$$;


-- As in 20261114235749_sites.sql, except sites inside the player's Scry
-- patches show as silhouettes, with their names.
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
      r.silhouette_m * cosh(extensions.st_y(m.g) / 6378137.0) as rr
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
        -- New: inside a Scry patch.
        when exists (select 1 from scry s where (c.px - s.zx) ^ 2 + (c.py - s.zy) ^ 2 <= s.zr ^ 2)
          then 'scried'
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



-- ---------------------------------------------------------------------------
-- 5. The Cartographers' Guild's wider walking strip
-- ---------------------------------------------------------------------------

-- Meters the Cartographers' Guild adds to each side of the walking strip:
-- its walkingStripM over the sheet's walkStripM (30), so 5 at level 1 and 25 at level 5.
create function private.cartographer_strip_m(p_user uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case when x.l > 0
    then greatest(0, (r -> 'buildings' -> 'cartographersGuild' -> 'levels' -> (x.l - 1) -> 'effects' ->> 'walkingStripM')::numeric
      - (r -> 'walking' ->> 'walkStripM')::numeric)
    else 0 end
  from (select private.building_level(p_user, 'cartographersGuild') as l, private.economy_rules() as r) x
$$;

-- As in 20261205090000_heroes.sql, except the walking strip (strip_m) also
-- gets the Cartographers' Guild's meters. Claiming, walking pay and the surge
-- all read the strip from here.
create or replace function private.hero_bonus(p_user uuid, p_key text)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce((private.hero_settings() -> private.hero(p_user) ->> p_key)::numeric, 0)
    + case when p_key = 'strip_m' then private.cartographer_strip_m(p_user) else 0 end
$$;

-- ---------------------------------------------------------------------------
-- 6. The API
-- ---------------------------------------------------------------------------

-- What the Trading Post, Mage Guild and Order of the Dawn screens and the map need.
create function private.powers_json(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with e as (
    select * from public.player_economy where user_id = p_user
  ),
  d as (
    select x.today, private.game_week(x.today) as week
    from e, lateral (select private.game_day(p_at, e.time_zone) as today) x
  ),
  br as (
    select * from private.beacon_reach(p_user)
  ),
  bought as (
    select coalesce(sum(t.crystal_bought), 0) as crystal, coalesce(sum(t.gems_bought), 0) as gems
    from public.trades t, d where t.user_id = p_user and t.week = d.week
  ),
  casts as (
    select
      bool_or(c.spell = 'lure' and c.game_day = d.today) as lure_today,
      bool_or(c.spell = 'farSight' and c.game_day = d.today) as far_sight_today,
      bool_or(c.spell = 'rally' and c.used_at is null) as rally_ready
    from public.spell_casts c, d where c.user_id = p_user
  )
  select jsonb_build_object(
    'tradeTickets', floor(e.trade_tickets),
    'tradingPostLevel', private.building_level(p_user, 'tradingPost'),
    'crystalBoughtThisWeek', bought.crystal,
    'gemsBoughtThisWeek', bought.gems,
    'mageGuildLevel', private.building_level(p_user, 'mageGuild'),
    'lureCastToday', coalesce(casts.lure_today, false),
    'farSightCastToday', coalesce(casts.far_sight_today, false),
    'rallyReady', coalesce(casts.rally_ready, false),
    'tomorrowOffers', case when casts.far_sight_today then private.detour_offers_json(p_user, d.today + 1) end,
    'beaconSlots', br.slots,
    'beaconRadiusM', br.radius_m,
    'beacons', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'lat', extensions.st_y(b.geom), 'lng', extensions.st_x(b.geom),
        'placedAt', b.placed_at, 'visitedThisWeek', private.visited_near(p_user, b.geom, br.radius_m, d.week, d.week + 7))
        order by b.id)
      from public.player_beacons b where b.user_id = p_user), '[]'::jsonb),
    'wards', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'lat', extensions.st_y(c.geom), 'lng', extensions.st_x(c.geom),
        'radiusM', c.radius_m, 'until', c.until) order by c.id)
      from public.spell_casts c where c.user_id = p_user and c.spell = 'ward' and c.until > p_at), '[]'::jsonb),
    'scries', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'lat', extensions.st_y(c.geom), 'lng', extensions.st_x(c.geom),
        'radiusM', c.radius_m, 'until', c.until) order by c.id)
      from public.spell_casts c where c.user_id = p_user and c.spell = 'scry' and c.until > p_at), '[]'::jsonb))
  from e, d, br, bought, casts
$$;

create function public.get_powers()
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
  perform private.ensure_economy(v_user);
  -- Pays this week's free trade tickets, with the tax.
  perform private.settle_keep_tax(v_user, now());
  return private.powers_json(v_user, now());
end;
$$;

comment on function public.get_powers() is
  'The caller''s trade tickets and limits, spells cast, beacons, Wards and Scry patches.';

create function public.trade(p_kind text, p_request_id uuid)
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
  return private.trade(v_user, p_kind, p_request_id, now())
    || jsonb_build_object('economy', private.economy_json(v_user, now()), 'powers', private.powers_json(v_user, now()));
end;
$$;

comment on function public.trade(text, uuid) is 'One trade at the Trading Post. Returns the result, the economy and the powers.';

create function public.cast_spell(
  p_spell text, p_request_id uuid, p_lat float8 default null, p_lng float8 default null, p_offer bigint default null
)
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
  return private.cast_spell(v_user, p_spell, p_request_id, now(), p_lat, p_lng, p_offer)
    || jsonb_build_object('economy', private.economy_json(v_user, now()), 'powers', private.powers_json(v_user, now()));
end;
$$;

comment on function public.cast_spell(text, uuid, float8, float8, bigint) is
  'Casts a Mage Guild spell. Returns the result, the economy and the powers.';

create function public.place_beacon(p_lat float8, p_lng float8, p_request_id uuid)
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
  return private.place_beacon(v_user, p_lat, p_lng, p_request_id, now())
    || jsonb_build_object('powers', private.powers_json(v_user, now()));
end;
$$;

comment on function public.place_beacon(float8, float8, uuid) is
  'Raises one of the caller''s beacons at a point they walked near this week. Returns the result and the powers.';

create function public.remove_beacon(p_id bigint)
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
  delete from public.player_beacons where id = p_id and user_id = v_user;
  return jsonb_build_object('ok', found, 'powers', private.powers_json(v_user, now()));
end;
$$;

comment on function public.remove_beacon(bigint) is 'Takes down one of the caller''s beacons, so it can be raised elsewhere.';

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on table public.trades, public.spell_casts, public.player_beacons from anon, authenticated;
grant select on table public.trades, public.spell_casts, public.player_beacons to authenticated;
alter table public.trades enable row level security;
alter table public.spell_casts enable row level security;
alter table public.player_beacons enable row level security;
create policy "Players can read their own trades" on public.trades
for select to authenticated using ((select auth.uid()) = user_id);
create policy "Players can read their own spells" on public.spell_casts
for select to authenticated using ((select auth.uid()) = user_id);
create policy "Players can read their own beacons" on public.player_beacons
for select to authenticated using ((select auth.uid()) = user_id);

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.get_powers() from public, anon;
revoke all on function public.trade(text, uuid) from public, anon;
revoke all on function public.cast_spell(text, uuid, float8, float8, bigint) from public, anon;
revoke all on function public.place_beacon(float8, float8, uuid) from public, anon;
revoke all on function public.remove_beacon(bigint) from public, anon;
grant execute on function public.get_powers() to authenticated;
grant execute on function public.trade(text, uuid) to authenticated;
grant execute on function public.cast_spell(text, uuid, float8, float8, bigint) to authenticated;
grant execute on function public.place_beacon(float8, float8, uuid) to authenticated;
grant execute on function public.remove_beacon(bigint) to authenticated;
