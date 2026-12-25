// Previews for the kingdom screen: the next level of a building, what blocks
// it, and what recruiting and upgrading units cost. The server applies the same
// rules (private.build and private.recruit in supabase/migrations/*_kingdom.sql,
// private.upgrade_units in *_unit_tiers.sql) and has the last word; these only
// decide what the buttons say.

import { heroCost, type HeroId } from './heroes';
import type { Kingdom, PlotId, RecruitableUnit } from './kingdomApi';
import { type BuildingId, rules, type Level, type ResourceId, type Resources, type UnitId } from './rules.generated';
import { type Tier, troopId, troopStats } from './troops';

export const RESOURCE_IDS: ResourceId[] = ['gold', 'wood', 'stone', 'crystal', 'gems'];

/** The next level of a building and why it can't be built now, if it can't. */
export type NextLevel = {
  level: number;
  cost: Resources;
  constructionXp: number;
  /** null when the server should accept it. */
  blocker: Blocker | null;
};

export type Blocker =
  | { reason: 'ruler_level'; required: number }
  | { reason: 'keep_level'; required: number }
  | { reason: 'daily_limit'; nextBuildAt: string | null }
  | { reason: 'not_enough'; missing: Partial<Resources> };

/** The next level of `building`, or null at its top level. */
export function nextLevel(
  building: PlotId,
  kingdom: Kingdom,
  balances: Resources,
  rulerLevel: number,
  hero?: HeroId | null,
): NextLevel | null {
  const def = rules.buildings[building];
  const current = kingdom.buildings[building] ?? 0;
  const lvl: Level | undefined = def.levels[current];
  if (current >= def.maxLevel || !lvl) return null;
  const cost = heroCost(lvl.cost, hero);
  return {
    level: lvl.level,
    cost,
    constructionXp: lvl.constructionXp,
    blocker: blocker(def.unlockRulerLevel, lvl, cost, kingdom, balances, rulerLevel),
  };
}

function blocker(unlockRulerLevel: number, lvl: Level, cost: Resources, kingdom: Kingdom, balances: Resources, rulerLevel: number): Blocker | null {
  const ruler = Math.max(unlockRulerLevel, lvl.requiredRulerLevel);
  if (rulerLevel < ruler) return { reason: 'ruler_level', required: ruler };
  if (lvl.requiredKeepLevel !== null && kingdom.buildings.keep < lvl.requiredKeepLevel) {
    return { reason: 'keep_level', required: lvl.requiredKeepLevel };
  }
  if (kingdom.buildsToday >= kingdom.buildsPerDay) return { reason: 'daily_limit', nextBuildAt: kingdom.nextBuildAt };
  const missing = shortfall(balances, cost);
  return missing ? { reason: 'not_enough', missing } : null;
}

/** What the kingdom's pill says while there's a build left today, or null once the day's are used. */
export function constructionsReady(kingdom: Kingdom): string | null {
  const left = kingdom.buildsPerDay - kingdom.buildsToday;
  if (left <= 0) return null;
  if (kingdom.foundingDay) return `First day: ${left} build${left === 1 ? '' : 's'} left`;
  return left === 1 ? 'You can build today' : `You can build ${left} times today`;
}

/** What's missing to pay `cost`, or null when the balances cover it. */
export function shortfall(balances: Resources, cost: Resources): Partial<Resources> | null {
  const missing: Partial<Resources> = {};
  for (const id of RESOURCE_IDS) if (balances[id] < cost[id]) missing[id] = Math.ceil(cost[id] - balances[id]);
  return Object.keys(missing).length > 0 ? missing : null;
}

function times(each: Resources, count: number): Resources {
  return Object.fromEntries(RESOURCE_IDS.map((id) => [id, each[id] * count])) as Resources;
}

/** The cost of `count` of a unit at `tier`. */
export function unitCost(unit: UnitId, count: number, tier: Tier = 1): Resources {
  return times(troopStats(troopId(unit, tier)).cost, count);
}

/** How many `each` the balances pay for. */
function affordable(each: Resources, balances: Resources, most: number): number {
  let n = most;
  for (const id of RESOURCE_IDS) if (each[id] > 0) n = Math.min(n, Math.floor(balances[id] / each[id]));
  return Math.max(0, n);
}

/** The level of the building that trains `unit`. */
function trainingLevel(unit: UnitId, kingdom: Kingdom): number {
  return (kingdom.buildings as Partial<Record<BuildingId, number>>)[rules.units[unit].building] ?? 0;
}

/** How many of a unit the player can recruit now at `tier`: the recruits available, limited by gold and other costs. */
export function affordableUnits(unit: RecruitableUnit, kingdom: Kingdom, balances: Resources, tier: Tier = 1): number {
  if (trainingLevel(unit, kingdom) < rules.units[unit].buildingLevel) return 0;
  return affordable(unitCost(unit, 1, tier), balances, kingdom.recruits[unit]?.available ?? 0);
}

/**
 * Units that join each week with their building at `buildingLevel`, as the server counts them
 * (private.weekly_recruits): the base, plus a share per level above the unlock level. A building
 * whose level sets the count itself (the Order of the Dawn's angelsPerWeek) uses that.
 */
export function weeklyRecruits(unit: UnitId, buildingLevel: number): number {
  const u = rules.units[unit];
  if (buildingLevel < u.buildingLevel) return 0;
  const effects: Record<string, number> = rules.buildings[u.building].levels[buildingLevel - 1]?.effects ?? {};
  if (typeof effects.angelsPerWeek === 'number') return effects.angelsPerWeek;
  return Math.round(u.recruitsPerWeek * (1 + rules.recruitment.barracksBonusPerLevel * (buildingLevel - u.buildingLevel)));
}

/** The cost of `count` Pikemen. */
export function pikemenCost(count: number): Resources {
  return unitCost('pikeman', count);
}

/** How many Pikemen the player can recruit now. */
export function affordablePikemen(kingdom: Kingdom, balances: Resources): number {
  return affordableUnits('pikeman', kingdom, balances);
}

/** Pikemen that join each week with the Barracks at `barracksLevel`. */
export function weeklyPikemen(barracksLevel: number): number {
  return weeklyRecruits('pikeman', barracksLevel);
}

/**
 * Which of its 3 paintings a building or a mine shows at a level: the first at level 1, the
 * second from level 2 (the first upgrade always shows), the third in the upper half of its levels.
 */
export function artTier(level: number, maxLevel: number): 1 | 2 | 3 {
  if (level <= 1) return 1;
  return level > (maxLevel + 1) / 2 ? 3 : 2;
}

/** The first level above `level` that changes its painting, or null once it shows the last one. */
export function nextLook(level: number, maxLevel: number): number | null {
  for (let l = Math.max(level, 1) + 1; l <= maxLevel; l++) {
    if (artTier(l, maxLevel) !== artTier(level, maxLevel)) return l;
  }
  return null;
}

/** "120 gold, 5 wood" for the non-zero amounts. */
export function formatResources(amounts: Partial<Resources>): string {
  const parts = RESOURCE_IDS.filter((id) => (amounts[id] ?? 0) > 0).map(
    (id) => `${new Intl.NumberFormat('en-US').format(amounts[id]!)} ${id === 'gems' && amounts[id] === 1 ? 'gem' : id}`,
  );
  return parts.length > 0 ? parts.join(', ') : 'free';
}
