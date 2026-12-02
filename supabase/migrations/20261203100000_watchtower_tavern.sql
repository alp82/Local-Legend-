-- The Watchtower and the Tavern can be built. Their effects already work: the Watchtower sets
-- the detour offers a day (20261115180000_detours.sql) and adds its defense bonus to the surge
-- (20261115210000_mist_surge.sql), and the Tavern raises the share of gem offers. Building,
-- the daily limit and the Keep cap come from the rules as for every other plot; this migration
-- only adds the two to the plots players can build.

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
  select array['keep', 'treasury', 'walls', 'barracks', 'archeryRange', 'watchtower', 'tavern'], array['pikeman', 'archer'], 1000
$$;

comment on function private.kingdom_settings() is 'Kingdom settings that are not in the economy sheet.';
