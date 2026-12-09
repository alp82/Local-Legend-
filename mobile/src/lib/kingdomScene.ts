// Where each building stands in the painted kingdom scene (UI Assets/Inside castle view -
// clean.png, 941 × 1672 px) and what its spot shows: a + to build, the building with its
// level, or a lock. Pure, so it can be tested without React Native.

import type { HeroId } from './heroes';
import { nextLevel } from './kingdom';
import { type Kingdom, PLOTS, type PlotId } from './kingdomApi';
import { type BuildingId, type Resources, rules } from './rules.generated';

export const SCENE = { width: 941, height: 1672 } as const;

export type Spot = {
  building: BuildingId;
  /** Center of the plot (or of the painted building) in scene pixels. */
  x: number;
  y: number;
  /** The building is part of the painting (the Keep on the hill, the Walls' gate). */
  painted?: boolean;
};

/**
 * Nine fenced plots for nine buildings, plus the painted Keep and gate. Earlier unlocks sit
 * closer to the path from the gate; the mockup's placements are kept where it had them
 * (Treasury top left, Mage Guild's dome top right, Stable on the right). The Archery Range has
 * the far top-right plot. The three late buildings (Ruler 20+) have no fenced plot or art yet:
 * the Order of the Dawn stands at the inner gatehouse, the Dawn Gate by the great tree under the
 * Keep, and the Grail Wonder on the compass square in the middle of town.
 */
export const SPOTS: Spot[] = [
  { building: 'keep', x: 560, y: 300, painted: true },
  { building: 'walls', x: 390, y: 1340, painted: true },
  { building: 'treasury', x: 300, y: 445 },
  { building: 'barracks', x: 215, y: 720 },
  { building: 'tavern', x: 390, y: 1040 },
  { building: 'watchtower', x: 750, y: 1165 },
  { building: 'stable', x: 730, y: 890 },
  { building: 'mageGuild', x: 695, y: 540 },
  { building: 'tradingPost', x: 805, y: 712 },
  { building: 'cartographersGuild', x: 835, y: 1048 },
  { building: 'archeryRange', x: 835, y: 478 },
  { building: 'orderOfTheDawn', x: 355, y: 585 },
  { building: 'dawnGate', x: 395, y: 300 },
  { building: 'grailWonder', x: 458, y: 738 },
];

export type SpotState =
  /** An empty plot the player can build on. `ready`: everything needed is there right now. */
  | { kind: 'build'; ready: boolean }
  /** A standing building. `upgradeReady`: its next level can be built right now. */
  | { kind: 'built'; level: number; maxLevel: number; upgradeReady: boolean }
  /** Not yet: the Ruler's level is too low. */
  | { kind: 'locked'; reason: 'ruler_level'; required: number };

export function isPlot(building: BuildingId): building is PlotId {
  return (PLOTS as readonly string[]).includes(building);
}

export function spotState(building: BuildingId, kingdom: Kingdom, balances: Resources, rulerLevel: number, hero?: HeroId | null): SpotState {
  const def = rules.buildings[building];
  if (rulerLevel < def.unlockRulerLevel) return { kind: 'locked', reason: 'ruler_level', required: def.unlockRulerLevel };
  // A building the server hasn't sent yet (one added in a newer release) is an empty plot.
  const level = kingdom.buildings[building] ?? 0;
  const next = nextLevel(building, kingdom, balances, rulerLevel, hero);
  const ready = next !== null && next.blocker === null;
  if (level === 0) return { kind: 'build', ready };
  return { kind: 'built', level, maxLevel: def.maxLevel, upgradeReady: ready };
}

/** One line for each building's sheet, in the game's plain voice. */
export const BUILDING_BLURBS: Record<BuildingId, string> = {
  keep: 'Your seat of power. It pays the daily gold tax, and no building can rise above its level.',
  treasury: 'Stores your gold, wood and stone. Upgrade it to hold more between walks.',
  walls: 'Your first defense when the Mist surges every Sunday night.',
  barracks: 'Trains Pikemen, who hold the line against the Mist.',
  archeryRange: 'Trains Archers, who hold the walls from a distance.',
  watchtower: 'Sees into the Mist: more detour offers each day, and a warning before each surge.',
  tavern: 'Where rumors are traded. Its regulars make your detour offers richer.',
  stable: 'Trains Knights, and makes bike rides claim more land and count for more.',
  mageGuild: 'Trains Battlemages, and teaches spells that bend the Mist and your detours.',
  tradingPost: 'Trade one resource for another with the game.',
  cartographersGuild: 'Pays more gold for new ground, and will widen the strip of land you claim as you walk.',
  orderOfTheDawn: 'Raises beacons at places you visit every week, keeping the Mist away from them.',
  dawnGate: 'Where Angels descend to guard the realm. The Mist grows weaker while one is home.',
  grailWonder: 'The legendary wonder at the end of the road: 3,000 gold a day, a richer harvest, and a frontier the Mist can never take.',
};
