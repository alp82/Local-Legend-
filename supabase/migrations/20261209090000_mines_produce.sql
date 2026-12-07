-- Captured mines produce (docs/economy.md#mines).
--
-- A mine on the player's land pays its level 1 output every game day, from the
-- day after it was captured: a Sawmill's wood, a Quarry's stone, a Gold Mine's
-- gold. It's paid with the Keep tax (private.settle_keep_tax, which runs when
-- the app loads the kingdom), for up to keep_tax_max_days missed days, into the
-- treasury against its caps. A mine whose land a surge takes stops paying until
-- it's taken back. Building mines up (more output) comes later.
--
-- Capturing a mine now pays 2 days of its output at once (it was 5), since the
-- mine keeps paying after that. What was already paid stays.

set lock_timeout = '3s';

create or replace function private.mine_capture_settings(
  out output_days numeric, -- The reward: this many days of the mine's level 1 output.
  out xp numeric           -- And this much XP.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 2, 30
$$;

alter table public.player_economy add column mines_paid_through date null;

comment on column public.player_economy.mines_paid_through is
  'The last game day the player''s mines were paid for (private.settle_mine_output). Null until the first time.';

alter table public.economy_ledger drop constraint economy_ledger_reason_check;
alter table public.economy_ledger add constraint economy_ledger_reason_check
  check (reason in ('start', 'keep_tax', 'walk', 'terrain', 'build', 'recruit', 'detour', 'surge', 'camp', 'scout', 'mine', 'mine_output'));
create unique index economy_ledger_mine_output_once_idx on public.economy_ledger (user_id, ref) where reason = 'mine_output';

comment on column public.economy_ledger.ref is
  'walk: the batch id, or close:<session id>. keep_tax and mine_output: the last game day paid. terrain: the area. mine: the site id.';

-- A mine of this site subtype at level 1: {produces, perDay}.
create function private.mine_output(p_subtype text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('produces', r ->> 'produces', 'perDay', (r -> 'levels' -> 0 ->> 'outputPerDay')::numeric)
  from (select private.economy_rules() -> 'mines' -> 'types' -> (
    case p_subtype when 'sawmill' then 'sawmill' when 'quarry' then 'quarry' when 'gold_mine' then 'goldMine' end) as r) x
  where r is not null
$$;

comment on function private.mine_output(text) is 'A mine''s level 1 daily output, by site subtype: {produces, perDay}.';

-- Pays the player's mines for the game days since they were last paid (the
-- first time: for today), each mine from the day after its capture, up to
-- keep_tax_max_days. Returns what it paid: {days, mines, gold, wood, stone}.
create function private.settle_mine_output(p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v public.player_economy := private.ensure_economy(p_user);
  v_today date;
  v_from date;
  v_max int := (select p.keep_tax_max_days from private.economy_placeholders() p);
  r record;
  v_days int;
  v_mines int := 0;
  v_gold numeric := 0;
  v_wood numeric := 0;
  v_stone numeric := 0;
begin
  -- One payer at a time.
  select * into v from public.player_economy where user_id = p_user for update;
  v_today := private.game_day(p_at, v.time_zone);
  v_from := coalesce(v.mines_paid_through, v_today - 1);
  if v_from >= v_today then
    return jsonb_build_object('days', 0, 'mines', 0, 'gold', 0, 'wood', 0, 'stone', 0);
  end if;

  for r in
    select private.mine_output(si.subtype) as o, private.game_day(cc.first_claimed_at, v.time_zone) as captured
    from public.claimed_cells cc
    join public.sites si on si.cell = cc.cell and si.kind = 'mine'
    where cc.user_id = p_user
  loop
    continue when r.o is null;
    -- The days after the last payment and after the capture, up to today.
    v_days := least(v_max, v_today - greatest(v_from, r.captured));
    continue when v_days <= 0;
    v_mines := v_mines + 1;
    case r.o ->> 'produces'
      when 'gold' then v_gold := v_gold + v_days * (r.o ->> 'perDay')::numeric;
      when 'wood' then v_wood := v_wood + v_days * (r.o ->> 'perDay')::numeric;
      when 'stone' then v_stone := v_stone + v_days * (r.o ->> 'perDay')::numeric;
      else null;
    end case;
  end loop;

  update public.player_economy set mines_paid_through = v_today where user_id = p_user;
  perform private.credit(p_user, 'mine_output', v_today::text, v_gold, v_wood, v_stone, 0, 0, 0,
    jsonb_build_object('mines', v_mines, 'from', v_from, 'through', v_today));
  return jsonb_build_object('days', v_today - v_from, 'mines', v_mines, 'gold', v_gold, 'wood', v_wood, 'stone', v_stone);
end;
$$;

comment on function private.settle_mine_output(uuid, timestamptz) is
  'Pays the daily output of the mines on the player''s land since they were last paid. Runs with the Keep tax.';

-- The Keep tax, and now the mines with it. As in 20261205090000_heroes.sql, except where marked.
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
  -- New: the mines' daily output.
  perform private.settle_mine_output(p_user, p_at);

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

revoke all on all functions in schema private from public, anon, authenticated;
