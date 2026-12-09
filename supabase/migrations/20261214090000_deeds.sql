-- Deeds: long goals in bronze, silver and gold tiers (docs/deeds.md).
--
-- The catalogue is the economy sheet's Deeds sheet, in the generated rules
-- (private.economy_rules() -> 'deeds'; the matching *_economy_rules.sql
-- migration). Each deed counts one measure, computed here from what the game
-- already records, so a player's history counts from the start:
--
--   kmWalked            km walked, on the player's land and off it (economy_days)
--   newGroundKm         km walked on new ground (economy_days)
--   daysInARow          the longest run of game days with at least walkingDayKm walked
--   chestsOpened        chests opened: detour offers collected
--   rareChests          the chests among them that held crystal or gems
--   lairsCleared        lairs (Mist camps) defeated
--   strongholdsCleared  tier 3 lairs, the strongholds, defeated
--   buildingLevels      levels built across the buildings (the Keep's starting level doesn't count)
--   keepLevel           the Keep's level
--   unitsRecruited      units recruited, ever: units lost in fights don't take progress away
--   minesCaptured       mines that came onto the player's land, ever (the capture pay, once per mine)
--   surgesHeld          surges held
--
-- A tier is reached when its measure is at least the tier's target. It pays
-- its reward once, when the player claims it with public.claim_deed:
-- resources through the ledger (capped by the Treasury, like every reward) and
-- Ruler XP. Claiming again returns the first claim with duplicate: true, so a
-- retry is safe. public.get_deeds lists every deed's progress, the tiers
-- claimed and the tiers ready to claim; public.get_news adds the ready tiers,
-- for the map to announce.

set lock_timeout = '3s';

-- ---------------------------------------------------------------------------
-- Claims
-- ---------------------------------------------------------------------------

alter table public.economy_ledger drop constraint economy_ledger_reason_check;
alter table public.economy_ledger add constraint economy_ledger_reason_check
  check (reason in ('start', 'keep_tax', 'walk', 'terrain', 'build', 'recruit', 'detour', 'surge', 'camp', 'scout',
                    'mine', 'mine_output', 'goal', 'tickets', 'trade', 'spell', 'deed'));
create unique index economy_ledger_deed_once_idx on public.economy_ledger (user_id, ref) where reason = 'deed';
comment on column public.economy_ledger.ref is
  'walk: the batch id, or close:<session id>. keep_tax and mine_output: the last game day paid. terrain: the area. mine: the site id. tickets: the game week. build, recruit, trade, spell: the request id. deed: <deed id>:<tier>.';

create table public.deed_claims (
  user_id uuid not null references auth.users (id) on delete cascade,
  deed text not null,
  tier text not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, deed, tier)
);

comment on table public.deed_claims is
  'Deed tiers claimed, once each (docs/deeds.md). Written only by claim_deed; owner-readable.';

revoke all on table public.deed_claims from anon, authenticated;
grant select on table public.deed_claims to authenticated;
alter table public.deed_claims enable row level security;
create policy "Players can read their own deeds" on public.deed_claims
for select to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Progress
-- ---------------------------------------------------------------------------

-- Every measure a deed can count, for one player: {kmWalked: 12.4, ...}.
create function private.deed_measures(p_user uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with r as (
    select private.economy_rules() as rules
  ),
  walked as (
    select d.game_day, d.usual_km + d.new_ground_km as km, d.new_ground_km
    from public.economy_days d
    where d.user_id = p_user
  ),
  -- Walking days in a row: consecutive days share game_day minus their rank.
  runs as (
    select count(*) as days
    from (
      select w.game_day - (row_number() over (order by w.game_day))::int as run
      from walked w, r
      where w.km >= (r.rules -> 'deeds' ->> 'walkingDayKm')::numeric
    ) x
    group by x.run
  ),
  chests as (
    select count(*) as opened, count(*) filter (where o.reward_kind in ('crystal', 'gem')) as rare
    from public.detour_offers o
    where o.user_id = p_user and o.collected_at is not null
  ),
  lairs as (
    select count(*) as cleared, count(*) filter (where c.tier = 3) as strongholds
    from public.mist_camps c
    where c.user_id = p_user and c.defeated_at is not null
  )
  select jsonb_build_object(
    'kmWalked', (select coalesce(sum(w.km), 0) from walked w),
    'newGroundKm', (select coalesce(sum(w.new_ground_km), 0) from walked w),
    'daysInARow', (select coalesce(max(runs.days), 0) from runs),
    'chestsOpened', (select chests.opened from chests),
    'rareChests', (select chests.rare from chests),
    'lairsCleared', (select lairs.cleared from lairs),
    'strongholdsCleared', (select lairs.strongholds from lairs),
    'buildingLevels', (
      select coalesce(sum(greatest(0, b.level - (r.rules -> 'buildings' -> b.building ->> 'startLevel')::int)), 0)
      from public.player_buildings b, r
      where b.user_id = p_user and (r.rules -> 'buildings') ? b.building),
    'keepLevel', private.building_level(p_user, 'keep'),
    'unitsRecruited', (
      select coalesce(sum(a.count), 0)
      from public.kingdom_actions a
      where a.user_id = p_user and a.kind = 'recruit'),
    'minesCaptured', (
      select count(*)
      from public.economy_ledger l
      where l.user_id = p_user and l.reason = 'mine'),
    'surgesHeld', (
      select count(*)
      from public.surge_results s
      where s.user_id = p_user and s.outcome = 'held'))
$$;

comment on function private.deed_measures(uuid) is
  'What each deed measure stands at for a player, from what the game records (docs/deeds.md).';

-- Every deed in the rules' order: [{id, progress, claimed: [tiers], ready: [tiers]}],
-- where ready lists the tiers reached and not claimed yet.
create function private.deeds_json(p_user uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with m as (
    select private.deed_measures(p_user) as v
  ),
  claims as (
    select c.deed, c.tier
    from public.deed_claims c
    where c.user_id = p_user
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', d ->> 'id',
      'progress', (m.v ->> (d ->> 'counts'))::numeric,
      'claimed', (
        select coalesce(jsonb_agg(t ->> 'tier' order by o), '[]'::jsonb)
        from jsonb_array_elements(d -> 'tiers') with ordinality as x (t, o)
        where exists (select 1 from claims c where c.deed = d ->> 'id' and c.tier = t ->> 'tier')),
      'ready', (
        select coalesce(jsonb_agg(t ->> 'tier' order by o), '[]'::jsonb)
        from jsonb_array_elements(d -> 'tiers') with ordinality as x (t, o)
        where (t ->> 'target')::numeric <= (m.v ->> (d ->> 'counts'))::numeric
          and not exists (select 1 from claims c where c.deed = d ->> 'id' and c.tier = t ->> 'tier')))
    order by i), '[]'::jsonb)
  from m, jsonb_array_elements(private.economy_rules() -> 'deeds' -> 'list') with ordinality as l (d, i)
$$;

comment on function private.deeds_json(uuid) is
  'Every deed''s progress, the tiers claimed and the tiers ready to claim, in the rules'' order.';

-- What a deed tier's claim paid, from the ledger: {reward: {gold, ...}, xp, capped}.
create function private.deed_paid(p_user uuid, p_deed text, p_tier text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'reward', jsonb_build_object('gold', l.gold, 'wood', l.wood, 'stone', l.stone, 'crystal', l.crystal, 'gems', l.gems),
    'xp', l.xp,
    'capped', l.details -> 'capped')
  from public.economy_ledger l
  where l.user_id = p_user and l.reason = 'deed' and l.ref = p_deed || ':' || p_tier
$$;

-- ---------------------------------------------------------------------------
-- API
-- ---------------------------------------------------------------------------

-- {deeds: [...as private.deeds_json]}. Settles the surge and the marches first, so a
-- surge that's due and a fight that's over count.
create function public.get_deeds()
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
  perform private.settle_surge(v_user, now());
  perform private.settle_marches(v_user, now());
  return jsonb_build_object('deeds', private.deeds_json(v_user));
end;
$$;

comment on function public.get_deeds() is
  'The caller''s deeds: progress, tiers claimed and tiers ready to claim (docs/deeds.md).';

-- Claims a reached deed tier and pays it once. Returns {ok: true, duplicate,
-- deed, tier, reward, xp, capped, rulerLevel, levelUp, deeds} or {ok: false,
-- reason: 'not_reached', deed, tier, progress, target}. Claiming a tier again
-- returns what the first claim paid, with duplicate: true. An unknown deed or
-- tier is an error (22023).
create function public.claim_deed(p_deed text, p_tier text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_deed jsonb;
  v_tier jsonb;
  v_progress numeric;
  v_xp_before numeric;
  v_xp_after numeric;
  v_paid jsonb;
  v_claimed int;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select d into v_deed
  from jsonb_array_elements(private.economy_rules() -> 'deeds' -> 'list') d
  where d ->> 'id' = p_deed;
  if v_deed is null then
    raise exception 'unknown deed %', p_deed using errcode = '22023';
  end if;
  select t into v_tier from jsonb_array_elements(v_deed -> 'tiers') t where t ->> 'tier' = p_tier;
  if v_tier is null then
    raise exception 'unknown tier % for deed %', p_tier, p_deed using errcode = '22023';
  end if;

  perform private.ensure_economy(v_user);
  if not exists (select 1 from public.deed_claims c where c.user_id = v_user and c.deed = p_deed and c.tier = p_tier) then
    perform private.settle_surge(v_user, now());
    perform private.settle_marches(v_user, now());
    v_progress := (private.deed_measures(v_user) ->> (v_deed ->> 'counts'))::numeric;
    if v_progress < (v_tier ->> 'target')::numeric then
      return jsonb_build_object('ok', false, 'reason', 'not_reached', 'deed', p_deed, 'tier', p_tier,
        'progress', v_progress, 'target', (v_tier ->> 'target')::numeric);
    end if;

    -- A concurrent claim of the same tier waits on this row and then finds it.
    insert into public.deed_claims (user_id, deed, tier) values (v_user, p_deed, p_tier)
    on conflict do nothing;
    get diagnostics v_claimed = row_count;
    if v_claimed = 1 then
      select e.ruler_xp into v_xp_before from public.player_economy e where e.user_id = v_user;
      perform private.credit(v_user, 'deed', p_deed || ':' || p_tier,
        (v_tier -> 'reward' ->> 'gold')::numeric, (v_tier -> 'reward' ->> 'wood')::numeric,
        (v_tier -> 'reward' ->> 'stone')::numeric, (v_tier -> 'reward' ->> 'crystal')::numeric,
        (v_tier -> 'reward' ->> 'gems')::numeric, (v_tier ->> 'xp')::numeric,
        jsonb_build_object('deed', p_deed, 'tier', p_tier));
      select e.ruler_xp into v_xp_after from public.player_economy e where e.user_id = v_user;
      v_paid := private.deed_paid(v_user, p_deed, p_tier);
      return jsonb_build_object('ok', true, 'duplicate', false, 'deed', p_deed, 'tier', p_tier)
        || coalesce(v_paid, jsonb_build_object('reward', v_tier -> 'reward', 'xp', 0, 'capped', null))
        || jsonb_build_object(
          'rulerLevel', private.ruler_level(v_xp_after),
          'levelUp', private.ruler_level(v_xp_after) > private.ruler_level(v_xp_before),
          'deeds', private.deeds_json(v_user));
    end if;
  end if;

  select e.ruler_xp into v_xp_after from public.player_economy e where e.user_id = v_user;
  return jsonb_build_object('ok', true, 'duplicate', true, 'deed', p_deed, 'tier', p_tier)
    || coalesce(private.deed_paid(v_user, p_deed, p_tier), jsonb_build_object('reward', v_tier -> 'reward', 'xp', 0, 'capped', null))
    || jsonb_build_object('rulerLevel', private.ruler_level(coalesce(v_xp_after, 0)), 'levelUp', false,
      'deeds', private.deeds_json(v_user));
end;
$$;

comment on function public.claim_deed(text, text) is
  'Claims a reached deed tier and pays its reward once; claiming again returns the first claim (docs/deeds.md).';

-- As in 20261210090000_scout_week.sql, plus {deeds: [{id: '<deed>:<tier>', deed,
-- tier, at}]}: the tiers ready to claim, for the map to announce once. at is now:
-- a tier has no moment it was reached.
create or replace function public.get_news()
returns jsonb
language plpgsql
volatile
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
  perform private.settle_scouts(v_user, now());
  return jsonb_build_object(
    'mines', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', si.id, 'subtype', si.subtype, 'name', si.name,
          'lat', round(extensions.st_y(si.geom)::numeric, 7), 'lng', round(extensions.st_x(si.geom)::numeric, 7),
          'at', cc.first_claimed_at,
          'reward', (select jsonb_build_object('gold', l.gold, 'wood', l.wood, 'stone', l.stone, 'xp', l.xp)
                     from public.economy_ledger l
                     where l.user_id = v_user and l.reason = 'mine' and l.ref = si.id))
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
      where o.user_id = v_user and o.collected_at > v_since), '[]'::jsonb),
    'scouts', coalesce((
      select jsonb_agg(private.scout_json(m) || jsonb_build_object('at', m.return_at) order by m.return_at, m.id)
      from public.scout_missions m
      where m.user_id = v_user and m.returned_at is not null and m.return_at > v_since), '[]'::jsonb),
    'nextScoutBackAt', (select min(m.return_at) from public.scout_missions m
                        where m.user_id = v_user and m.returned_at is null),
    'deeds', coalesce((
      select jsonb_agg(jsonb_build_object('id', (d ->> 'id') || ':' || t, 'deed', d ->> 'id', 'tier', t, 'at', now())
        order by i, o)
      from jsonb_array_elements(private.deeds_json(v_user)) with ordinality as l (d, i),
        jsonb_array_elements_text(d -> 'ready') with ordinality as r (t, o)), '[]'::jsonb));
end;
$$;

comment on function public.get_news() is
  'The mines that came onto the caller''s land, the chests they opened and the scouts back in the last 7 days, and the deed tiers ready to claim, for the app to announce once.';

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.get_deeds() from public, anon;
revoke all on function public.claim_deed(text, text) from public, anon;
revoke all on function public.get_news() from public, anon;
grant execute on function public.get_deeds() to authenticated;
grant execute on function public.claim_deed(text, text) to authenticated;
grant execute on function public.get_news() to authenticated;
