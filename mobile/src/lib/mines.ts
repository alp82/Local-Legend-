// Mines on the map: which game mine a map site is, and what its card says. The rules
// (lib/rules.generated.ts) hold the costs and daily output; the server can't build mines yet,
// so the card says the mine gives nothing now, what it would give once built, and how to get there.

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
  sawmill: 'Saws wood from the trees around it. Visit it once a week to keep it running.',
  quarry: 'Cuts stone from the busy blocks around it. Visit it once a week to keep it running.',
  goldMine: 'Digs gold from a busy street. Visit it once a week to keep it running.',
};

/**
 * Capturing a mine (its land becoming the player's) pays once: this many days of its level 1
 * output, and this much XP. The server's own values are private.mine_capture_settings() in
 * supabase/migrations/*_mine_capture.sql; keep the two the same.
 */
export const MINE_CAPTURE_DAYS = 5;
export const MINE_CAPTURE_XP = 30;

/** What capturing this mine pays: its resource and XP. */
export function captureReward(id: MineId): { resource: ResourceId; amount: number; xp: number } {
  const mine = rules.mines.types[id];
  return { resource: mine.produces, amount: mine.levels[0].outputPerDay * MINE_CAPTURE_DAYS, xp: MINE_CAPTURE_XP };
}

export type MineCardInfo = {
  name: string;
  produces: ResourceId;
  outputPerDay: number;
  cost: Resources;
  xp: number;
  levelLine: string;
  /** "Once built: +3 stone a day · now: nothing", so it's clear the mine gives nothing yet. */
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
  const unlock = rules.mines.unlockRulerLevel;
  const capture = captureReward(id);
  const paid = `+${capture.amount} ${capture.resource}, +${capture.xp} XP`;
  let levelLine: string;
  let actionLabel: string;
  let hint: string;
  if (!owned) {
    levelLine = 'Under the Mist';
    actionLabel = 'Walk there first';
    hint = 'Walk around it to make its land yours.';
  } else if (rulerLevel < unlock) {
    levelLine = `Yours · locked until Ruler Lv. ${unlock}`;
    actionLabel = `Build at Ruler Lv. ${unlock}`;
    hint = `Its daily output starts once it's built, and mines can be built from Ruler level ${unlock}. You're level ${rulerLevel}.`;
  } else {
    levelLine = 'Yours · not built yet';
    actionLabel = 'Build · coming soon';
    hint = "Its daily output starts once it's built. Building mines comes in a later update.";
  }
  return {
    name: mine.name,
    produces: mine.produces,
    outputPerDay: first.outputPerDay,
    cost: first.cost,
    xp: first.constructionXp,
    levelLine,
    yieldsLine: `Once built: +${first.outputPerDay} ${mine.produces} a day · now: nothing`,
    actionLabel,
    captureLine: owned ? `Captured: ${paid}, paid once` : `Capture it: ${paid}, once`,
    hint,
  };
}
