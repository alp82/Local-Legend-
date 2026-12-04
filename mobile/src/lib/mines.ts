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
  let levelLine: string;
  let actionLabel: string;
  let hint: string;
  if (!owned) {
    levelLine = 'Under the Mist';
    actionLabel = 'Walk there first';
    hint = 'Walk closer to reveal it and make the land around it yours.';
  } else if (rulerLevel < unlock) {
    levelLine = `Yours · locked until Ruler Lv. ${unlock}`;
    actionLabel = `Build at Ruler Lv. ${unlock}`;
    hint = `It's on your land, but it gives nothing until it's built, and mines can be built from Ruler level ${unlock}. You're level ${rulerLevel}.`;
  } else {
    levelLine = 'Yours · not built yet';
    actionLabel = 'Build · coming soon';
    hint = "It's on your land, but it gives nothing until it's built. Building mines comes in a later update.";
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
    hint,
  };
}
