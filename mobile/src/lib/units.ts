// What each unit's card says. Numbers come from the rules (lib/rules.generated.ts); the type,
// the passive and the joke come from the design document (section 11). The server recruits the
// units in RECRUITABLE_UNITS (lib/kingdomApi.ts): all of them, at Tier I or II (lib/troops.ts).

import { formatResources } from './kingdom';
import { type Kingdom, RECRUITABLE_UNITS, type RecruitableUnit, type RecruitResult, type UpgradeResult } from './kingdomApi';
import { rules, type UnitId } from './rules.generated';
import { type Tier, troopId, troopName } from './troops';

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
  const troop = troopId(r.unit, r.tier ?? 1);
  const units = troopName(troop, 2);
  if (r.ok) return `${r.count} ${troopName(troop, r.count)} recruited. You now have ${r.garrison}.`;
  switch (r.reason) {
    case 'needs_building': {
      const building = rules.buildings[rules.units[r.unit].building].name;
      return r.required <= 1 ? `Build the ${building} to recruit ${units}.` : `${units} need the ${building} at level ${r.required}.`;
    }
    case 'ruler_level':
      return `${units} need Ruler level ${r.required}.`;
    case 'not_enough_recruits':
      return `Only ${r.available} recruits are available this week.`;
    case 'not_enough':
      return `Missing ${formatResources(r.missing)}.`;
  }
}

/** One line for an upgrade call's result. */
export function upgradeOutcome(r: UpgradeResult): string {
  if (r.ok) return `${r.count} ${troopName(r.unit, r.count)} upgraded to Tier II. You now have ${r.garrison} ${troopName(troopId(r.unit, 2), r.garrison)}.`;
  switch (r.reason) {
    case 'needs_building':
      return `Tier II needs the ${rules.buildings[rules.units[r.unit].building].name} at level ${r.required}.`;
    case 'ruler_level':
      return `Tier II needs Ruler level ${r.required}.`;
    case 'not_enough_units':
      return r.available === 0
        ? `No ${troopName(r.unit, 2)} are home to upgrade.`
        : `Only ${r.available} ${troopName(r.unit, r.available)} ${r.available === 1 ? 'is' : 'are'} home to upgrade.`;
    case 'not_enough':
      return `Missing ${formatResources(r.missing)}.`;
  }
}

export type UnitStatus =
  /** Recruitable now (its building is high enough). */
  | { kind: 'ready' }
  /** Its building isn't built, or not high enough yet. */
  | { kind: 'locked'; building: string; level: number };

export function unitStatus(unit: UnitId, kingdom: Kingdom): UnitStatus {
  const u = rules.units[unit];
  const building = rules.buildings[u.building].name;
  const have = (kingdom.buildings as Record<string, number>)[u.building] ?? 0;
  return have >= u.buildingLevel ? { kind: 'ready' } : { kind: 'locked', building, level: u.buildingLevel };
}

/** How many of a unit the player has at home, both tiers. */
export function garrisonOf(unit: UnitId, kingdom: Kingdom): number {
  return garrisonAt(unit, 1, kingdom) + garrisonAt(unit, 2, kingdom);
}

/** How many of a unit at one tier the player has at home. */
export function garrisonAt(unit: UnitId, tier: Tier, kingdom: Kingdom): number {
  return kingdom.garrison[troopId(unit, tier)] ?? 0;
}
