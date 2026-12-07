import { describe, expect, it } from '@jest/globals';

import { captureReward, mineCard, mineForSite } from '../mines';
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

  it("shows what a captured mine makes now, and level 2's cost and XP from the rules", () => {
    const [first, second] = rules.mines.types.quarry.levels;
    expect(mineCard('quarry', true, unlock)).toMatchObject({
      name: 'Quarry',
      produces: 'stone',
      outputPerDay: first.outputPerDay,
      cost: second.cost,
      xp: second.constructionXp,
      levelLine: 'Yours · Lv. 1',
      actionLabel: 'Upgrade · coming soon',
    });
  });

  it('shows no cost for a mine under the Mist', () => {
    expect(mineCard('quarry', false, unlock)).toMatchObject({ cost: undefined, xp: undefined });
  });

  it('pays 2 days of output and 30 XP once for capturing a mine', () => {
    const first = rules.mines.types.quarry.levels[0];
    expect(captureReward('quarry')).toEqual({ resource: 'stone', amount: first.outputPerDay * 2, xp: 30 });
    expect(mineCard('quarry', false, unlock).captureLine).toBe(`Capture it: +${first.outputPerDay * 2} stone, +30 XP, once`);
    expect(mineCard('quarry', true, unlock).captureLine).toBe(`Captured: +${first.outputPerDay * 2} stone, +30 XP, paid once`);
  });

  it('says a captured mine produces every day, and what level 2 would', () => {
    const [first, second] = rules.mines.types.quarry.levels;
    expect(mineCard('quarry', true, unlock).yieldsLine).toBe(`+${first.outputPerDay} stone a day · Lv. 2: +${second.outputPerDay}`);
    expect(mineCard('quarry', false, unlock).yieldsLine).toBe(`Once yours: +${first.outputPerDay} stone a day`);
  });

  it('says a silhouette is under the Mist, before any level check', () => {
    expect(mineCard('sawmill', false, 30).levelLine).toBe('Under the Mist');
  });

  it('locks upgrading until the Ruler level that unlocks mines', () => {
    expect(mineCard('goldMine', true, unlock - 1)).toMatchObject({
      levelLine: `Yours · Lv. 1 · Lv. 2 at Ruler Lv. ${unlock}`,
      actionLabel: `Upgrade at Ruler Lv. ${unlock}`,
    });
  });
});
