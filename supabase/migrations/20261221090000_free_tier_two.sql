-- Tier II without the upgrade (docs/kingdom.md, "Tiers"): once a unit's Tier II
-- opens (its building and the Ruler reach rules.units.<unit>.tier2), every Tier I
-- unit of it at home becomes Tier II, free. Recruits arrive as Tier II as before.
-- A player keeps one tier of each unit, which is all a phone screen has room for,
-- and building the next level is what makes the army stronger.
--
-- private.promote_troops does it, and private.settle_marches calls it last, so
-- everything that settles marches promotes: get_kingdom, get_army, recruiting, the
-- surge. Units out on a march are promoted when they come home. Building also
-- promotes after the new level, so a Barracks upgrade shows its Tier II at once.
--
-- public.upgrade_units stays for apps from before this: with no Tier I units left
-- at home it answers not_enough_units.

set lock_timeout = '3s';

-- Turns the player's Tier I units at home into Tier II, for every unit whose
-- Tier II is open. Returns {unit: how many were promoted}, {} when none were.
create function private.promote_troops(p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  g record;
  v_done jsonb := '{}'::jsonb;
begin
  for g in
    select pg.unit, pg.count
    from public.player_garrison pg
    where pg.user_id = p_user and pg.count > 0
      and pg.unit = any ((private.kingdom_settings()).recruitable_units)
      and private.troop_locked(p_user, private.troop(pg.unit || '-2')) is null
    order by pg.unit
    for update
  loop
    delete from public.player_garrison pg where pg.user_id = p_user and pg.unit = g.unit;
    insert into public.player_garrison as x (user_id, unit, count, updated_at)
    values (p_user, g.unit || '-2', g.count, p_at)
    on conflict (user_id, unit) do update set count = x.count + excluded.count, updated_at = excluded.updated_at;
    v_done := v_done || jsonb_build_object(g.unit, g.count);
  end loop;
  return v_done;
end;
$$;

comment on function private.promote_troops(uuid, timestamptz) is
  'Turns Tier I units at home into Tier II, free, for every unit whose Tier II is open. Returns {unit: count}.';

-- As in 20261204090000_mist_camps.sql, except where marked.
create or replace function private.settle_marches(p_user uuid, p_at timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  m record;
begin
  perform private.ensure_economy(p_user);
  for m in
    select id from public.marches
    where user_id = p_user and fought_at is null and arrive_at <= p_at
    order by arrive_at
  loop
    perform private.fight(m.id);
  end loop;

  for m in
    select * from public.marches
    where user_id = p_user and returned_at is null and fought_at is not null and return_at <= p_at
    order by return_at
  loop
    insert into public.player_garrison as g (user_id, unit, count, updated_at)
    select p_user, u.key, u.value::int - coalesce((m.result -> 'lost' ->> u.key)::int, 0), m.return_at
    from jsonb_each_text(m.units) u
    where u.value::int - coalesce((m.result -> 'lost' ->> u.key)::int, 0) > 0
    on conflict (user_id, unit) do update set count = g.count + excluded.count, updated_at = excluded.updated_at;
    update public.marches set returned_at = m.return_at where id = m.id;
  end loop;

  -- New: Tier I units at home become Tier II once it's open, the ones just home included.
  perform private.promote_troops(p_user, p_at);
end;
$$;

comment on function private.settle_marches(uuid, timestamptz) is
  'Fights every march that has reached its camp by p_at, brings home every army whose return time has passed, and promotes Tier I units at home whose Tier II is open.';

-- As in 20261204090000_mist_camps.sql, except where marked.
create or replace function public.build_building(p_building text, p_level int, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_result jsonb;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  perform private.settle_surge(v_user, now());
  perform private.settle_marches(v_user, now());
  v_result := private.build(v_user, p_building, p_level, p_request_id, now());
  -- New: a level that opens a Tier II promotes that unit at once.
  perform private.promote_troops(v_user, now());
  return v_result || jsonb_build_object('economy', private.economy_json(v_user, now()),
    'kingdom', private.kingdom_json(v_user, now()));
end;
$$;

revoke all on function private.promote_troops(uuid, timestamptz) from public, anon, authenticated;
