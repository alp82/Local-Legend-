// Unit tiers. Once a unit's building and the Ruler reach the levels in rules.units.<unit>.tier2 (or
// tier3), its recruits arrive at that tier and the server promotes the ones the player has, for free
// (supabase/migrations/*_unit_tier_three.sql). Tier II hits harder and defends better; Tier III is the
// defensive tier, with Tier II's Attack and much more Defense. Each tier has its own name: Pikemen
// become Shieldwardens, then Lionguards.
// The server counts each tier on its own under a troop id: the unit's id for Tier I ('pikeman'), and
// the unit's id with '-2' or '-3' for the others ('pikeman-2'), as private.troop does.
// docs/kingdom.md, "Tiers", has the rules.

import { type Resources, rules, type UnitId } from './rules.generated';

export type Tier = 1 | 2 | 3;
export type TroopId = UnitId | `${UnitId}-2` | `${UnitId}-3`;
/** How many of each troop: a garrison, an army on a march, its losses. */
export type Troops = Partial<Record<TroopId, number>>;

/** The highest tier this app can show. The server promotes no further (get_kingdom's p_top_tier). */
export const TOP_TIER: Tier = 3;
/** Every tier, best first. */
export const TIERS: Tier[] = [3, 2, 1];

const UNIT_ORDER: UnitId[] = ['pikeman', 'archer', 'knight', 'battlemage', 'angel'];

export function troopId(unit: UnitId, tier: Tier): TroopId {
  return tier === 1 ? unit : `${unit}-${tier}`;
}

/** Every troop, weakest unit first, each unit's best tier first. */
export const TROOP_IDS: TroopId[] = UNIT_ORDER.flatMap((u) => TIERS.map((t) => troopId(u, t)));

export function unitOf(troop: TroopId): UnitId {
  return troop.replace(/-[23]$/, '') as UnitId;
}

export function tierOf(troop: TroopId): Tier {
  return troop.endsWith('-3') ? 3 : troop.endsWith('-2') ? 2 : 1;
}

/** What a tier above the first needs, and its numbers. */
function tierRules(unit: UnitId, tier: 2 | 3) {
  return tier === 3 ? rules.units[unit].tier3 : rules.units[unit].tier2;
}

export type TroopStats = { attack: number; defense: number; power: number; cost: Resources };

/** A troop's Attack, Defense, power (what counts in the surge) and price. */
export function troopStats(troop: TroopId): TroopStats {
  const unit = unitOf(troop);
  const tier = tierOf(troop);
  const s = tier === 1 ? rules.units[unit] : tierRules(unit, tier);
  return { attack: s.attack, defense: s.defense, power: s.power, cost: s.cost };
}

/** Each unit's name at Tiers II and III, one and many. Tier I goes by the unit's own name from the rules. */
export const TIER_NAMES: Record<2 | 3, Record<UnitId, { one: string; many: string }>> = {
  2: {
    pikeman: { one: 'Shieldwarden', many: 'Shieldwardens' },
    archer: { one: 'Mist Ranger', many: 'Mist Rangers' },
    knight: { one: 'Dawn Rider', many: 'Dawn Riders' },
    battlemage: { one: 'Stormcaller', many: 'Stormcallers' },
    angel: { one: 'Seraph', many: 'Seraphim' },
  },
  3: {
    pikeman: { one: 'Lionguard', many: 'Lionguards' },
    archer: { one: 'Sentinel', many: 'Sentinels' },
    knight: { one: 'Paladin', many: 'Paladins' },
    battlemage: { one: 'Wardweaver', many: 'Wardweavers' },
    angel: { one: 'Archangel', many: 'Archangels' },
  },
};

/** How much a tier adds to the Attack and Defense of the one before it. Null for Tier I. */
export function tierGain(unit: UnitId, tier: Tier): { attack: number; defense: number } | null {
  if (tier === 1) return null;
  const [now, before] = [troopStats(troopId(unit, tier)), troopStats(troopId(unit, (tier - 1) as Tier))];
  return { attack: now.attack - before.attack, defense: now.defense - before.defense };
}

/** "I", "II" or "III". */
export function tierNumeral(tier: Tier): string {
  return 'I'.repeat(tier);
}

/** "Pikeman", "Shieldwardens": the troop's name, plural unless `count` is 1. */
export function troopName(troop: TroopId, count = 1): string {
  const unit = unitOf(troop);
  const tier = tierOf(troop);
  if (tier !== 1) return count === 1 ? TIER_NAMES[tier][unit].one : TIER_NAMES[tier][unit].many;
  const name = rules.units[unit].name;
  return count === 1 ? name : name.endsWith('man') ? `${name.slice(0, -3)}men` : `${name}s`;
}

type Buildings = Partial<Record<string, number>>;

/**
 * The tier `unit` recruits at: the highest one whose building and Ruler levels are reached, as
 * private.troop_locked checks it.
 */
export function openTier(unit: UnitId, buildings: Buildings, rulerLevel: number): Tier {
  const have = buildings[rules.units[unit].building] ?? 0;
  const open = (tier: 2 | 3) => have >= tierRules(unit, tier).buildingLevel && rulerLevel >= tierRules(unit, tier).rulerLevel;
  return open(3) ? 3 : open(2) ? 2 : 1;
}

/** What the next tier still needs, "Shieldwardens at Barracks level 2 and Ruler level 5", leaving out what's done. Null at the top tier. */
export function nextTierText(unit: UnitId, buildings: Buildings, rulerLevel: number): string | null {
  const tier = openTier(unit, buildings, rulerLevel);
  if (tier === 3) return null;
  const next = tier === 1 ? 2 : 3;
  const { building } = rules.units[unit];
  const needs = tierRules(unit, next);
  const parts = [];
  if ((buildings[building] ?? 0) < needs.buildingLevel) parts.push(`${rules.buildings[building].name} level ${needs.buildingLevel}`);
  if (rulerLevel < needs.rulerLevel) parts.push(`Ruler level ${needs.rulerLevel}`);
  return `${TIER_NAMES[next][unit].many} at ${parts.join(' and ')}`;
}

/** The sum of `count` of a troop's numbers, over a set of troops. */
export function troopsTotal(troops: Troops, of: (s: TroopStats) => number): number {
  return (Object.keys(troops) as TroopId[]).reduce((sum, t) => sum + (troops[t] ?? 0) * (rules.units[unitOf(t)] ? of(troopStats(t)) : 0), 0);
}
