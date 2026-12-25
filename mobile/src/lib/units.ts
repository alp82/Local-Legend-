// What each unit's card says. Numbers come from the rules (lib/rules.generated.ts). The server
// recruits the units in RECRUITABLE_UNITS (lib/kingdomApi.ts): all of them, at Tier I, II or III
// (lib/troops.ts).

import { formatResources } from './kingdom';
import { type Kingdom, RECRUITABLE_UNITS, type RecruitableUnit, type RecruitResult } from './kingdomApi';
import { rules, type UnitId } from './rules.generated';
import { type Tier, TIERS, troopId, troopName } from './troops';

export type UnitInfo = {
  /** Shown on the card's gold plaque. */
  type: string;
  /** What it's good at, in plain words, for each tier (docs/words.md). Two lines on its screen. */
  about: Record<Tier, string>;
};

export const UNIT_INFO: Record<UnitId, UnitInfo> = {
  pikeman: {
    type: 'Infantry',
    about: {
      1: 'Cheap and sturdy. Keep them home: if the Mist breaks through, you lose only half as many.',
      2: 'A Pikeman with a heavier shield. Strong at home, and still cheap.',
      3: 'The most Defense you can get for your gold. Keep plenty of them at home.',
    },
  },
  archer: {
    type: 'Ranged',
    about: {
      1: 'Good at raiding lairs. Archers always come home, unless the lair is a trap.',
      2: 'Hits harder than an Archer, and still comes home from every lair that isn’t a trap.',
      3: 'Hits as hard as a Mist Ranger, and helps hold your land too.',
    },
  },
  knight: {
    type: 'Cavalry',
    about: {
      1: 'Good at attack and defense, and twice as fast as units on foot.',
      2: 'A stronger Knight. Send Dawn Riders on their own to reach far lairs quickly.',
      3: 'A rider in full plate. As fast as a Dawn Rider, and much harder to break.',
    },
  },
  battlemage: {
    type: 'Magic',
    about: {
      1: 'Hits harder than a Knight but is easy to hurt. Best sent to raid lairs.',
      2: 'High Attack, low Defense. Send Stormcallers to the toughest lairs.',
      3: 'Raids as well as a Stormcaller, and is worth keeping home for a surge.',
    },
  },
  angel: {
    type: 'Light',
    about: {
      1: 'Worth about six Knights, and the fastest unit you can send.',
      2: 'Half again as strong as an Angel, at home and on a raid.',
      3: 'The strongest unit in the game, and the best defender you can recruit.',
    },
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
      return `You can recruit only ${r.available} more this week.`;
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

/** How many of a unit the player has at home, all tiers. */
export function garrisonOf(unit: UnitId, kingdom: Kingdom): number {
  return TIERS.reduce((sum, tier) => sum + garrisonAt(unit, tier, kingdom), 0);
}

/** How many of a unit at one tier the player has at home. */
export function garrisonAt(unit: UnitId, tier: Tier, kingdom: Kingdom): number {
  return kingdom.garrison[troopId(unit, tier)] ?? 0;
}
