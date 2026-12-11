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

/** What the kingdom's pill says while a construction is open today, or null once the day's are used. */
export function constructionsReady(kingdom: Kingdom): string | null {
  const left = kingdom.buildsPerDay - kingdom.buildsToday;
  if (left <= 0) return null;
  if (kingdom.foundingDay) return `Founding day: ${left} construction${left === 1 ? '' : 's'} left`;
  return left === 1 ? 'A construction is ready today' : `${left} constructions ready today`;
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

/** The cost of upgrading `count` of a unit from Tier I to Tier II: the difference in price. */
export function upgradeCost(unit: UnitId, count: number): Resources {
  return times(rules.units[unit].tier2.upgradeCost, count);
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

/** How many Tier I units of `unit` at home the player can upgrade now, by what they cost; 0 before Tier II is open. */
export function affordableUpgrades(unit: UnitId, kingdom: Kingdom, balances: Resources, tier: Tier): number {
  if (tier !== 2) return 0;
  return affordable(upgradeCost(unit, 1), balances, kingdom.garrison[unit] ?? 0);
}

/**
 * Units that join each week with their building at `buildingLevel`, as the server counts them
 * (private.weekly_recruits): the base, plus a share per level above the unlock level. A building
 * whose level sets the count itself (the Dawn Gate's angelsPerWeek) uses that.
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

/** Art tier 1 to 3 for a building level, spread evenly over its levels. */
export function artTier(level: number, maxLevel: number): 1 | 2 | 3 {
  if (level <= 1) return 1;
  return Math.min(3, 1 + Math.floor(((level - 1) * 3) / maxLevel)) as 1 | 2 | 3;
}

/** "120 gold, 5 wood" for the non-zero amounts. */
export function formatResources(amounts: Partial<Resources>): string {
  const parts = RESOURCE_IDS.filter((id) => (amounts[id] ?? 0) > 0).map(
    (id) => `${new Intl.NumberFormat('en-US').format(amounts[id]!)} ${id}`,
  );
  return parts.length > 0 ? parts.join(', ') : 'free';
}
