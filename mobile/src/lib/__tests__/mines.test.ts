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
      levelLine: 'Build · Lv. 1',
    });
  });

  it('says a silhouette is under the Mist, before any level check', () => {
    expect(mineCard('sawmill', false, 30).levelLine).toBe('Under the Mist');
  });

  it('locks owned mines until the Ruler level that unlocks mines', () => {
    expect(mineCard('goldMine', true, unlock - 1).levelLine).toBe(`Locked · Ruler Lv. ${unlock}`);
  });
});
