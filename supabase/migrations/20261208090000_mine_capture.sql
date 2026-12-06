-- Capturing a mine pays (docs/economy.md#capturing-a-mine).
--
-- The first time a mine comes onto a player's land (a walk claims its cell, or
-- a pocket the walk closed holds it), the player gets 5 days of its level 1
-- output at once (a Sawmill's wood, a Quarry's stone, a Gold Mine's gold) and
-- 30 XP. Once per mine per player, ever: losing the land to a surge and taking
-- it back doesn't pay again. Mines already on players' land are paid once now.
-- Building mines comes later; this makes capturing one worth something today,
-- and its wood or stone helps build the next.

set lock_timeout = '3s';

create function private.mine_capture_settings(
  out output_days numeric, -- The reward: this many days of the mine's level 1 output.
  out xp numeric           -- And this much XP.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 5, 30
$$;

comment on function private.mine_capture_settings() is 'Capturing a mine: placeholders until the economy sheet has them (docs/economy.md).';

alter table public.economy_ledger drop constraint economy_ledger_reason_check;
alter table public.economy_ledger add constraint economy_ledger_reason_check
  check (reason in ('start', 'keep_tax', 'walk', 'terrain', 'build', 'recruit', 'detour', 'surge', 'camp', 'scout', 'mine'));
create unique index economy_ledger_mine_once_idx on public.economy_ledger (user_id, ref) where reason = 'mine';

comment on column public.economy_ledger.ref is
  'walk: the batch id, or close:<session id>. keep_tax: the last game day paid. terrain: the area. mine: the site id.';

-- What capturing a mine of this site subtype pays: {gold, wood, stone, xp}.
create function private.mine_capture_reward(p_subtype text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with m as (
    select t.produces, (t.lvl ->> 'outputPerDay')::numeric * s.output_days as amount, s.xp
    from private.mine_capture_settings() s,
      lateral (
        select r ->> 'produces' as produces, r -> 'levels' -> 0 as lvl
        from (select private.economy_rules() -> 'mines' -> 'types' -> (
          case p_subtype when 'sawmill' then 'sawmill' when 'quarry' then 'quarry' when 'gold_mine' then 'goldMine' end) as r) x
      ) t
  )
  select jsonb_build_object(
    'gold', case when m.produces = 'gold' then m.amount else 0 end,
    'wood', case when m.produces = 'wood' then m.amount else 0 end,
    'stone', case when m.produces = 'stone' then m.amount else 0 end,
    'xp', m.xp)
  from m
  where m.produces is not null
$$;

comment on function private.mine_capture_reward(text) is 'What capturing a mine pays, by site subtype: {gold, wood, stone, xp}.';

-- Pays for the mines on the player's land not paid yet: those on p_cells, or
-- all of them when p_cells is null. Returns how many were paid.
create function private.pay_mine_captures(p_user uuid, p_cells bigint[] default null)
returns int
language plpgsql
set search_path = ''
as $$
declare
  r record;
  v jsonb;
  v_paid int := 0;
begin
  for r in
    select si.id, si.subtype, si.name
    from public.claimed_cells cc
    join public.sites si on si.cell = cc.cell and si.kind = 'mine'
    where cc.user_id = p_user
      and (p_cells is null or cc.cell = any (p_cells))
      and not exists (
        select 1 from public.economy_ledger l
        where l.user_id = p_user and l.reason = 'mine' and l.ref = si.id)
    order by si.id
  loop
    v := private.mine_capture_reward(r.subtype);
    continue when v is null;
    perform private.ensure_economy(p_user);
    perform private.credit(p_user, 'mine', r.id,
      (v ->> 'gold')::numeric, (v ->> 'wood')::numeric, (v ->> 'stone')::numeric, 0, 0, (v ->> 'xp')::numeric,
      jsonb_build_object('subtype', r.subtype, 'name', r.name));
    v_paid := v_paid + 1;
  end loop;
  return v_paid;
end;
$$;

comment on function private.pay_mine_captures(uuid, bigint[]) is
  'Pays the capture reward once for each mine on the player''s land (on p_cells, or anywhere) not paid yet.';

-- The walk's claim, the pockets it closed, then the mines on any of them.
create or replace function private.claim_settled(
  p_user uuid, p_session text, p_from timestamptz, p_to timestamptz, p_ref text,
  out new_cells int, out reward jsonb, out detours jsonb
)
language plpgsql
set search_path = ''
as $$
declare
  v_cells bigint[];
begin
  select c.new_cells, c.reward, c.detours into new_cells, reward, detours
  from private.claim_walk(p_user, p_session, p_from, p_to, p_ref) c;
  if new_cells > 0 then
    -- The cells the walk claimed in this range carry its times.
    v_cells := array(select cc.cell from public.claimed_cells cc
                     where cc.user_id = p_user and cc.first_claimed_at between p_from and p_to);
    perform private.fill_pockets(p_user, v_cells, p_to);
    -- Again, with the pockets (claimed at p_to).
    perform private.pay_mine_captures(p_user,
      array(select cc.cell from public.claimed_cells cc
            where cc.user_id = p_user and cc.first_claimed_at between p_from and p_to));
  end if;
end;
$$;

comment on function private.claim_settled(uuid, text, timestamptz, timestamptz, text) is
  'Claims the settled walking in [p_from, p_to] (private.claim_walk), then the small fenced-in pockets it closed, then pays for the mines captured.';

-- The mines already on players' land: paid once now.
do $$
declare
  u uuid;
begin
  for u in
    select distinct cc.user_id
    from public.claimed_cells cc
    join public.sites si on si.cell = cc.cell and si.kind = 'mine'
  loop
    perform private.pay_mine_captures(u);
  end loop;
end;
$$;

-- News: each captured mine now says what capturing it paid.
create or replace function public.get_news()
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
      where o.user_id = v_user and o.collected_at > v_since), '[]'::jsonb));
end;
$$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.get_news() from public, anon;
grant execute on function public.get_news() to authenticated;
