// Mines on the map: which game mine a map site is, and what its card says. The rules
// (lib/rules.generated.ts) hold the costs and daily output. A captured mine produces its level 1
// output every day (the server pays it with the Keep tax); upgrading it for more comes later, so
// the card says what it makes now, what level 2 would make and cost, and how to get there.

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

export type MineCardInfo = {
  name: string;
  produces: ResourceId;
  /** What it makes a day now (level 1), once it's the player's. */
  outputPerDay: number;
  /** Level 2's cost and XP, for a mine of the player's; none for one under the Mist. */
  cost?: Resources;
  xp?: number;
  levelLine: string;
  /** "+3 stone a day · Lv. 2: +5", or "Once yours: +3 stone a day". */
  yieldsLine: string;
  /** The button: why it can't be pressed. */
  actionLabel: string;
  /** "Capture it: +15 stone, +30 XP", or what capturing it paid once it's the player's. */
  captureLine: string;
  hint: string;
};

/**
 * What a mine's card shows. `owned`: the site is on the player's land (not a silhouette
 * under the Mist).
 */
export function mineCard(id: MineId, owned: boolean, rulerLevel: number): MineCardInfo {
  const mine = rules.mines.types[id];
  const first = mine.levels[0];
  const second = mine.levels[1];
  const unlock = rules.mines.unlockRulerLevel;
  const capture = captureReward(id);
  const paid = `+${capture.amount} ${capture.resource}, +${capture.xp} XP`;
  let levelLine: string;
  let actionLabel: string;
  let hint: string;
  if (!owned) {
    levelLine = 'Under the Mist';
    actionLabel = 'Walk there first';
    hint = `Walk around it to make its land yours. Then it makes ${first.outputPerDay} ${mine.produces} every day.`;
  } else if (rulerLevel < unlock) {
    levelLine = `Yours · Lv. 1 · Lv. 2 at Ruler Lv. ${unlock}`;
    actionLabel = `Upgrade at Ruler Lv. ${unlock}`;
    hint = `It pays into your treasury every day, from the day after you captured it. Upgrading mines unlocks at Ruler level ${unlock}; you're level ${rulerLevel}.`;
  } else {
    levelLine = 'Yours · Lv. 1';
    actionLabel = 'Upgrade · coming soon';
    hint = 'It pays into your treasury every day, from the day after you captured it. Upgrading mines comes in a later update.';
  }
  return {
    name: mine.name,
    produces: mine.produces,
    outputPerDay: first.outputPerDay,
    cost: owned && second ? second.cost : undefined,
    xp: owned && second ? second.constructionXp : undefined,
    levelLine,
    yieldsLine: owned
      ? `+${first.outputPerDay} ${mine.produces} a day${second ? ` · Lv. 2: +${second.outputPerDay}` : ''}`
      : `Once yours: +${first.outputPerDay} ${mine.produces} a day`,
    actionLabel,
    captureLine: owned ? `Captured: ${paid}, paid once` : `Capture it: ${paid}, once`,
    hint,
  };
}
