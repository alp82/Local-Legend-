// What each unit's card says. Numbers come from the rules (lib/rules.generated.ts); the type,
// the passive and the joke come from the design document (section 11). The server recruits the
// units in RECRUITABLE_UNITS (lib/kingdomApi.ts); the others show as coming soon.

import { formatResources } from './kingdom';
import { type Kingdom, RECRUITABLE_UNITS, type RecruitableUnit, type RecruitResult } from './kingdomApi';
import { rules, type UnitId } from './rules.generated';

export type UnitInfo = {
  /** Shown on the card's gold plaque. */
  type: string;
  /** A rule that's in the game, shown first on the parchment. */
  passive: { name: string; text: string } | null;
  /** One line in the game's voice. */
  joke: string;
};

export const UNIT_INFO: Record<UnitId, UnitInfo> = {
  pikeman: {
    type: 'Infantry',
    passive: { name: 'Stand firm', text: 'Loses half as many as other units when the Mist breaks through.' },
    joke: 'Has held this corner since Tuesday. Nobody told him he can leave.',
  },
  archer: {
    type: 'Ranged',
    passive: null,
    joke: 'Can hit a pigeon at two hundred paces. The pigeon has filed a complaint.',
  },
  knight: {
    type: 'Cavalry',
    passive: null,
    joke: 'Rides into the Mist without fear, and without directions.',
  },
  battlemage: {
    type: 'Magic',
    passive: null,
    joke: 'Nine years studying fire. Mostly uses it to dry socks.',
  },
  angel: {
    type: 'Light',
    passive: null,
    joke: 'Came down from the heavens to defend your kingdom. Still surprised by the potholes.',
  },
};

export function isRecruitable(unit: UnitId): unit is RecruitableUnit {
  return (RECRUITABLE_UNITS as readonly UnitId[]).includes(unit);
}

/** Plural unit names for messages: Pikemen, Archers… */
export function unitPlural(unit: UnitId): string {
  const name = rules.units[unit].name;
  return name.endsWith('man') ? `${name.slice(0, -3)}men` : `${name}s`;
}

/** One line for a recruit call's result. */
export function recruitOutcome(r: RecruitResult): string {
  const units = unitPlural(r.unit);
  if (r.ok) return `${r.count} ${units} recruited. You now have ${r.garrison}.`;
  switch (r.reason) {
    case 'needs_building':
      return `Build the ${rules.buildings[rules.units[r.unit].building].name} to recruit ${units}.`;
    case 'not_enough_recruits':
      return `Only ${r.available} recruits are available this week.`;
    case 'not_enough':
      return `Missing ${formatResources(r.missing)}.`;
  }
}

export type UnitStatus =
  /** Recruitable now (its building is high enough). */
  | { kind: 'ready' }
  /** Its building isn't built, or not high enough yet. */
  | { kind: 'locked'; building: string; level: number }
  /** In the rules, but the game can't recruit it yet. */
  | { kind: 'coming_soon'; building: string; level: number };

export function unitStatus(unit: UnitId, kingdom: Kingdom): UnitStatus {
  const u = rules.units[unit];
  const building = rules.buildings[u.building].name;
  if (!isRecruitable(unit)) return { kind: 'coming_soon', building, level: u.buildingLevel };
  const have = (kingdom.buildings as Record<string, number>)[u.building] ?? 0;
  return have >= u.buildingLevel ? { kind: 'ready' } : { kind: 'locked', building, level: u.buildingLevel };
}

/** How many of a unit the player owns. */
export function garrisonOf(unit: UnitId, kingdom: Kingdom): number {
  return (kingdom.garrison as Partial<Record<UnitId, number>>)[unit] ?? 0;
}
