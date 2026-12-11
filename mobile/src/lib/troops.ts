// Unit tiers. A unit's recruits arrive as Tier II once its building and the Ruler reach the levels in
// rules.units.<unit>.tier2; units already owned stay Tier I until the player pays the difference.
// The server counts each tier on its own under a troop id: the unit's id for Tier I ('pikeman'), and
// the unit's id with '-2' for Tier II ('pikeman-2'), as private.troop does
// (supabase/migrations/*_unit_tiers.sql). docs/kingdom.md, "Tiers", has the rules.

import { type Resources, rules, type UnitId } from './rules.generated';

export type Tier = 1 | 2;
export type TroopId = UnitId | `${UnitId}-2`;
/** How many of each troop: a garrison, an army on a march, its losses. */
export type Troops = Partial<Record<TroopId, number>>;

const UNIT_ORDER: UnitId[] = ['pikeman', 'archer', 'knight', 'battlemage', 'angel'];

/** Every troop, weakest unit first, each unit's Tier II before its Tier I. */
export const TROOP_IDS: TroopId[] = UNIT_ORDER.flatMap((u) => [`${u}-2` as const, u]);

export function troopId(unit: UnitId, tier: Tier): TroopId {
  return tier === 2 ? `${unit}-2` : unit;
}

export function unitOf(troop: TroopId): UnitId {
  return troop.replace(/-2$/, '') as UnitId;
}

export function tierOf(troop: TroopId): Tier {
  return troop.endsWith('-2') ? 2 : 1;
}

export type TroopStats = { attack: number; defense: number; power: number; cost: Resources };

/** A troop's Attack, Defense, power (what counts in the surge) and price. */
export function troopStats(troop: TroopId): TroopStats {
  const u = rules.units[unitOf(troop)];
  const s = tierOf(troop) === 2 ? u.tier2 : u;
  return { attack: s.attack, defense: s.defense, power: s.power, cost: s.cost };
}

/** "I" or "II". */
export function tierNumeral(tier: Tier): string {
  return tier === 2 ? 'II' : 'I';
}

/** "Pikeman", "Pikemen II": the name, plural unless `count` is 1, with the tier from Tier II. */
export function troopName(troop: TroopId, count = 1): string {
  const name = rules.units[unitOf(troop)].name;
  const plural = count === 1 ? name : name.endsWith('man') ? `${name.slice(0, -3)}men` : `${name}s`;
  return tierOf(troop) === 2 ? `${plural} II` : plural;
}

/**
 * The tier `unit` recruits at: 2 once its building and the Ruler reach rules.units.<unit>.tier2,
 * as private.troop_locked checks it.
 */
export function openTier(unit: UnitId, buildings: Partial<Record<string, number>>, rulerLevel: number): Tier {
  const t = rules.units[unit].tier2;
  return (buildings[rules.units[unit].building] ?? 0) >= t.buildingLevel && rulerLevel >= t.rulerLevel ? 2 : 1;
}

/** What Tier II still needs, or null once it's open. */
export function tier2Needs(
  unit: UnitId,
  buildings: Partial<Record<string, number>>,
  rulerLevel: number,
): { building: string; level: number; rulerLevel: number } | null {
  if (openTier(unit, buildings, rulerLevel) === 2) return null;
  const u = rules.units[unit];
  return { building: rules.buildings[u.building].name, level: u.tier2.buildingLevel, rulerLevel: u.tier2.rulerLevel };
}

/** "Tier II at Barracks level 2 and Ruler level 5", leaving out what's done. */
export function tier2NeedsText(unit: UnitId, buildings: Partial<Record<string, number>>, rulerLevel: number): string | null {
  const needs = tier2Needs(unit, buildings, rulerLevel);
  if (!needs) return null;
  const parts = [];
  if ((buildings[rules.units[unit].building] ?? 0) < needs.level) parts.push(`${needs.building} level ${needs.level}`);
  if (rulerLevel < needs.rulerLevel) parts.push(`Ruler level ${needs.rulerLevel}`);
  return `Tier II at ${parts.join(' and ')}`;
}

/** The sum of `count` of a troop's numbers, over a set of troops. */
export function troopsTotal(troops: Troops, of: (s: TroopStats) => number): number {
  return (Object.keys(troops) as TroopId[]).reduce((sum, t) => sum + (troops[t] ?? 0) * (rules.units[unitOf(t)] ? of(troopStats(t)) : 0), 0);
}
