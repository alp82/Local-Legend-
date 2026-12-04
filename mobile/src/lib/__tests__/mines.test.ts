import { describe, expect, it } from '@jest/globals';

import { mineCard, mineForSite } from '../mines';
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

  it('shows level 1 cost, output and XP from the rules', () => {
    const first = rules.mines.types.quarry.levels[0];
    expect(mineCard('quarry', true, unlock)).toMatchObject({
      name: 'Quarry',
      produces: 'stone',
      outputPerDay: first.outputPerDay,
      cost: first.cost,
      xp: first.constructionXp,
      levelLine: 'Yours · not built yet',
      actionLabel: 'Build · coming soon',
    });
  });

  it('says the mine gives nothing until it is built', () => {
    const first = rules.mines.types.quarry.levels[0];
    expect(mineCard('quarry', true, unlock).yieldsLine).toBe(`Once built: +${first.outputPerDay} stone a day · now: nothing`);
  });

  it('says a silhouette is under the Mist, before any level check', () => {
    expect(mineCard('sawmill', false, 30).levelLine).toBe('Under the Mist');
  });

  it('locks owned mines until the Ruler level that unlocks mines', () => {
    expect(mineCard('goldMine', true, unlock - 1)).toMatchObject({
      levelLine: `Yours · locked until Ruler Lv. ${unlock}`,
      actionLabel: `Build at Ruler Lv. ${unlock}`,
    });
  });
});
