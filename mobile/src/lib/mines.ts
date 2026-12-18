// Mines on the map: which game mine a map site is, and what its card says. The rules
// (lib/rules.generated.ts) hold the costs and daily output. A captured mine is level 1 and
// produces every day (the server pays it with the Keep tax); upgrading it, one level at a time,
// makes it produce more. An upgrade is a construction like a building's: it needs the mines'
// Ruler level and the level's Keep and Ruler levels, a construction left today, and its cost.
// The server (private.upgrade_mine in supabase/migrations/*_all_buildings.sql) has the last word.

import { heroCost, type HeroId } from './heroes';
import { artTier, formatResources, shortfall } from './kingdom';
import { type MineId, type ResourceId, type Resources, rules } from './rules.generated';

/** Site subtypes from the sites function → mines in the rules. */
const SITE_MINES: Record<string, MineId> = {
  sawmill: 'sawmill',
  quarry: 'quarry',
  gold_mine: 'goldMine',
};

export function mineForSite(subtype: string): MineId | null {
  return SITE_MINES[subtype] ?? null;
}

/** Which of its three paintings a mine shows at a level. */
export function mineLook(id: MineId, level: number): 1 | 2 | 3 {
  return artTier(level, rules.mines.types[id].maxLevel);
}

export const MINE_BLURBS: Record<MineId, string> = {
  sawmill: 'Saws wood from the trees around it.',
  quarry: 'Cuts stone from the busy blocks around it.',
  goldMine: 'Digs gold from a busy street.',
};

/**
 * Capturing a mine (its land becoming the player's) pays once: this many days of its level 1
 * output, and this much XP; after that it produces every day. The server's own values are
 * private.mine_capture_settings() (latest in supabase/migrations/*_mines_produce.sql); keep the
 * two the same.
 */
export const MINE_CAPTURE_DAYS = 2;
export const MINE_CAPTURE_XP = 30;

/** What capturing this mine pays: its resource and XP. */
export function captureReward(id: MineId): { resource: ResourceId; amount: number; xp: number } {
  const mine = rules.mines.types[id];
  return { resource: mine.produces, amount: mine.levels[0].outputPerDay * MINE_CAPTURE_DAYS, xp: MINE_CAPTURE_XP };
}

/** A captured mine as the server sees it (get_mine), with what the card needs from the player. */
export type MineState = {
  level: number;
  keepLevel: number;
  /** A construction is left today. */
  constructionOpen: boolean;
  balances?: Resources;
  hero?: HeroId | null;
};

const FRESH: MineState = { level: 1, keepLevel: 1, constructionOpen: true };

export type MineCardInfo = {
  name: string;
  produces: ResourceId;
  /** What it makes a day now (at its level), once it's the player's. */
  outputPerDay: number;
  /** The next level's cost and XP, for a mine of the player's below its top level. */
  cost?: Resources;
  xp?: number;
  /** The level the Upgrade button builds, or null when it can't. */
  upgradeTo: number | null;
  levelLine: string;
  /** "+3 stone a day · Lv. 2: +5", or "Once yours: +3 stone a day". */
  yieldsLine: string;
  /** The button's label. */
  actionLabel: string;
  /** "Capture it: +15 stone, +30 XP", or what capturing it paid once it's the player's. */
  captureLine: string;
  hint: string;
};

/**
 * What a mine's card shows. `owned`: the site is on the player's land (not a silhouette
 * under the Mist). `state`: its level and what the player has, once loaded.
 */
export function mineCard(id: MineId, owned: boolean, rulerLevel: number, state: MineState = FRESH): MineCardInfo {
  const mine = rules.mines.types[id];
  const level = Math.max(1, Math.min(state.level, mine.levels.length));
  const current = mine.levels[level - 1];
  const next = mine.levels[level];
  const capture = captureReward(id);
  const paid = `+${capture.amount} ${capture.resource}, +${capture.xp} XP`;
  const base = {
    name: mine.name,
    produces: mine.produces,
    captureLine: owned ? `Captured: ${paid}, paid once` : `Capture it: ${paid}, once`,
  };
  if (!owned) {
    return {
      ...base,
      outputPerDay: mine.levels[0].outputPerDay,
      upgradeTo: null,
      levelLine: 'Under the Mist',
      yieldsLine: `Once yours: +${mine.levels[0].outputPerDay} ${mine.produces} a day`,
      actionLabel: 'Walk there first',
      hint: `Walk around it to make its land yours. Then it makes ${mine.levels[0].outputPerDay} ${mine.produces} every day.`,
    };
  }
  const yieldsLine = `+${current.outputPerDay} ${mine.produces} a day${next ? ` · Lv. ${level + 1}: +${next.outputPerDay}` : ''}`;
  const pays = 'It pays into your treasury every day, from the day after you captured it.';
  if (!next) {
    return { ...base, outputPerDay: current.outputPerDay, upgradeTo: null, levelLine: `Yours · Lv. ${level} · Max`, yieldsLine, actionLabel: 'At its top level', hint: pays };
  }
  const cost = heroCost(next.cost, state.hero);
  const withNext = { ...base, outputPerDay: current.outputPerDay, cost, xp: next.constructionXp, yieldsLine };
  const ruler = Math.max(rules.mines.unlockRulerLevel, next.requiredRulerLevel);
  if (rulerLevel < ruler) {
    return {
      ...withNext,
      upgradeTo: null,
      levelLine: `Yours · Lv. ${level} · Lv. ${level + 1} at Ruler Lv. ${ruler}`,
      actionLabel: `Upgrade at Ruler Lv. ${ruler}`,
      hint: `${pays} Level ${level + 1} needs Ruler level ${ruler}; you're level ${rulerLevel}.`,
    };
  }
  const levelLine = `Yours · Lv. ${level} → Lv. ${level + 1}`;
  if (next.requiredKeepLevel !== null && state.keepLevel < next.requiredKeepLevel) {
    return {
      ...withNext,
      upgradeTo: null,
      levelLine,
      actionLabel: `Upgrade at Keep Lv. ${next.requiredKeepLevel}`,
      hint: `${pays} Level ${level + 1} needs Keep level ${next.requiredKeepLevel}.`,
    };
  }
  if (!state.constructionOpen) {
    return { ...withNext, upgradeTo: null, levelLine, actionLabel: 'Upgrade tomorrow', hint: `${pays} An upgrade is a construction, and today's are used.` };
  }
  const missing = state.balances ? shortfall(state.balances, cost) : null;
  if (missing) {
    return { ...withNext, upgradeTo: null, levelLine, actionLabel: 'Upgrade', hint: `${pays} Missing ${formatResources(missing)}.` };
  }
  return {
    ...withNext,
    upgradeTo: level + 1,
    levelLine,
    actionLabel: `Upgrade to Lv. ${level + 1}`,
    hint: `${pays} Upgrading uses one of today's constructions.`,
  };
}
