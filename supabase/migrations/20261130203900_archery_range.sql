-- The Archery Range: a building of its own for Archers, as in the design document (section 9),
-- instead of Barracks level 3. The economy sheet now has it (unlocks at Ruler level 7, 3
-- levels, Archers from level 1; 20261130203844_economy_rules.sql), so building, recruiting,
-- the weekly recruit pool and the surge's garrison power pick it up from the rules.
-- This migration only lets players build it and recruit Archers.

set lock_timeout = '3s';

create or replace function private.kingdom_settings(
  out plots text[],              -- Buildings on the kingdom screen. Only these can be built.
  out recruitable_units text[],  -- Units players can recruit for now.
  out max_recruit_per_request int -- Input guard, not a game rule.
)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select array['keep', 'treasury', 'walls', 'barracks', 'archeryRange'], array['pikeman', 'archer'], 1000
$$;

comment on function private.kingdom_settings() is 'Kingdom settings that are not in the economy sheet.';
