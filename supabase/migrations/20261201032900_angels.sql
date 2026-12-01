-- The fifth unit line is the Angels, trained at the Dawn Gate (design
-- document), not the Dragons of the Dragon Roost. The economy rules
-- (20261201032804_economy_rules.sql) rename the ids: dragonRoost -> dawnGate,
-- dragon -> angel. Nobody could recruit Dragons and the Dragon Roost needs
-- Ruler 25, so these updates should find no rows; they keep any that exist.

-- Every migration sets a lock timeout for the session (docs/deploy.md).
set lock_timeout = '3s';

update public.player_buildings set building = 'dawnGate' where building = 'dragonRoost';
update public.player_garrison set unit = 'angel' where unit = 'dragon';
update public.kingdom_actions set building = 'dawnGate' where building = 'dragonRoost';
update public.kingdom_actions set unit = 'angel' where unit = 'dragon';
