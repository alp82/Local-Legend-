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
  /** How wide its painting is, in scene pixels, where it isn't PLOT_ART. */
  size?: number;
  /** It hangs in the sky: it drifts gently, and its shape shows in the haze before it's built. */
  floats?: boolean;
};

/** How wide a building's painting is on a fenced plot, in scene pixels. */
export const PLOT_ART = 207;

/**
 * Nine fenced plots for nine buildings, plus the painted Keep and gate. Earlier unlocks sit
 * closer to the path from the gate; the mockup's placements are kept where it had them
 * (Treasury top left, Mage Guild's dome top right, Stable on the right). The Archery Range has
 * the far top-right plot. The two late buildings have no fenced plot: the Order of the Dawn
 * (dawnGate) floats in the sky to the right of the Keep, clear of its flag and of the pills over
 * the left of the sky, and the Grail Wonder stands on the compass square in the middle of town.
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
  { building: 'dawnGate', x: 800, y: 210, size: 280, floats: true },
  { building: 'grailWonder', x: 458, y: 738, size: 250 },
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
  keep: 'Pays gold every day. No building can be higher than your Keep.',
  treasury: 'Stores gold, wood and stone. Upgrade it to hold more.',
  walls: 'Defend your land in the Sunday surge.',
  barracks: 'Trains Pikemen, who are good at defending your land.',
  archeryRange: 'Trains Archers, who are good at raiding lairs.',
  watchtower: 'Shows more of the Mist, sends scouts, and brings more detours a day.',
  tavern: 'More of your detours pay gems.',
  stable: 'Trains Knights, who are fast and strong.',
  mageGuild: 'Trains Battlemages and teaches you spells.',
  tradingPost: 'Trade one resource for another.',
  cartographersGuild: 'New land pays more gold, and your walks claim a wider strip.',
  dawnGate: 'Brings Angels, the strongest units.',
  grailWonder: 'Pays 3,000 gold a day, adds 25% to every walk, and the Mist can’t take your land.',
};
