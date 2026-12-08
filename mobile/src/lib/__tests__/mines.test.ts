import { describe, expect, it } from '@jest/globals';

import { captureReward, mineCard, mineForSite, type MineState } from '../mines';
import { rules } from '../rules.generated';

describe('mineForSite', () => {
  it('maps the sites function subtypes to the rules mines', () => {
    expect(mineForSite('sawmill')).toBe('sawmill');
    expect(mineForSite('quarry')).toBe('quarry');
    expect(mineForSite('gold_mine')).toBe('goldMine');
    expect(mineForSite('cafe')).toBeNull();
  });
});

describe('mineCard', () => {
  const unlock = rules.mines.unlockRulerLevel;
  const rich = { gold: 1e6, wood: 1e4, stone: 1e4, crystal: 1e3, gems: 1e3 };
  const ready: MineState = { level: 1, keepLevel: 10, constructionOpen: true, balances: rich };
  const [first, second, third] = rules.mines.types.quarry.levels;

  it("shows what a captured mine makes now, and the next level's cost and XP from the rules", () => {
    expect(mineCard('quarry', true, 30, ready)).toMatchObject({
      name: 'Quarry',
      produces: 'stone',
      outputPerDay: first.outputPerDay,
      cost: second.cost,
      xp: second.constructionXp,
      levelLine: 'Yours · Lv. 1 → Lv. 2',
      actionLabel: 'Upgrade to Lv. 2',
      upgradeTo: 2,
    });
  });

  it('shows a higher level its own output and the level after it', () => {
    const card = mineCard('quarry', true, 30, { ...ready, level: 2 });
    expect(card).toMatchObject({ outputPerDay: second.outputPerDay, cost: third.cost, upgradeTo: 3 });
    expect(card.yieldsLine).toBe(`+${second.outputPerDay} stone a day · Lv. 3: +${third.outputPerDay}`);
  });

  it('stops at the top level', () => {
    const top = rules.mines.types.quarry.levels.length;
    const card = mineCard('quarry', true, 30, { ...ready, level: top });
    expect(card).toMatchObject({ levelLine: `Yours · Lv. ${top} · Max`, actionLabel: 'At its top level', upgradeTo: null });
    expect(card.cost).toBeUndefined();
  });

  it('shows no cost for a mine under the Mist', () => {
    const card = mineCard('quarry', false, unlock);
    expect([card.cost, card.xp, card.upgradeTo]).toEqual([undefined, undefined, null]);
  });

  it('pays 2 days of output and 30 XP once for capturing a mine', () => {
    expect(captureReward('quarry')).toEqual({ resource: 'stone', amount: first.outputPerDay * 2, xp: 30 });
    expect(mineCard('quarry', false, unlock).captureLine).toBe(`Capture it: +${first.outputPerDay * 2} stone, +30 XP, once`);
    expect(mineCard('quarry', true, unlock).captureLine).toBe(`Captured: +${first.outputPerDay * 2} stone, +30 XP, paid once`);
  });

  it('says a captured mine produces every day, and what level 2 would', () => {
    expect(mineCard('quarry', true, unlock).yieldsLine).toBe(`+${first.outputPerDay} stone a day · Lv. 2: +${second.outputPerDay}`);
    expect(mineCard('quarry', false, unlock).yieldsLine).toBe(`Once yours: +${first.outputPerDay} stone a day`);
  });

  it('says a silhouette is under the Mist, before any level check', () => {
    expect(mineCard('sawmill', false, 30).levelLine).toBe('Under the Mist');
  });

  it("waits for the Ruler level of mines and of the level, then the Keep's", () => {
    const ruler = Math.max(unlock, rules.mines.types.goldMine.levels[1].requiredRulerLevel);
    expect(mineCard('goldMine', true, ruler - 1, ready)).toMatchObject({
      levelLine: `Yours · Lv. 1 · Lv. 2 at Ruler Lv. ${ruler}`,
      actionLabel: `Upgrade at Ruler Lv. ${ruler}`,
      upgradeTo: null,
    });
    const keep = rules.mines.types.goldMine.levels[1].requiredKeepLevel ?? 1;
    expect(mineCard('goldMine', true, 30, { ...ready, keepLevel: keep - 1 })).toMatchObject({
      actionLabel: `Upgrade at Keep Lv. ${keep}`,
      upgradeTo: null,
    });
  });

  it("needs one of today's constructions, and the cost", () => {
    expect(mineCard('quarry', true, 30, { ...ready, constructionOpen: false })).toMatchObject({
      actionLabel: 'Upgrade tomorrow',
      upgradeTo: null,
    });
    const broke = { gold: 0, wood: 0, stone: 0, crystal: 0, gems: 0 };
    const card = mineCard('quarry', true, 30, { ...ready, balances: broke });
    expect(card.upgradeTo).toBeNull();
    expect(card.hint).toContain(`Missing ${second.cost.gold} gold`);
  });

  it("takes the Builder's discount on wood and stone", () => {
    const cost = mineCard('goldMine', true, 30, { ...ready, hero: 'builder' }).cost!;
    const full = rules.mines.types.goldMine.levels[1].cost;
    expect(cost.gold).toBe(full.gold);
    expect(cost.stone).toBeLessThan(full.stone);
  });
});
