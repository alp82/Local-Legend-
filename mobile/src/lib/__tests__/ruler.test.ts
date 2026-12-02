import { describe, expect, it } from '@jest/globals';

import { nextUnlocks, unlockLadder } from '../ruler';
import { rules } from '../rules.generated';

describe('unlockLadder', () => {
  it('lists each unlock at its Ruler level, in order', () => {
    const ladder = unlockLadder();
    expect(ladder.map((u) => u.level)).toEqual([...ladder.map((u) => u.level)].sort((a, b) => a - b));
    const at = (level: number) => ladder.find((u) => u.level === level)?.items ?? [];
    expect(at(rules.buildings.archeryRange.unlockRulerLevel)).toContain('Archery Range (Archers)');
    expect(at(rules.buildings.tradingPost.unlockRulerLevel)).toContain('Trading Post');
    expect(at(rules.mines.unlockRulerLevel)).toContain('Mines');
    expect(at(rules.construction.secondBuilderRulerLevel)).toContain('A second construction a day');
  });

  it('puts units trained above level 1 where their building level needs the Ruler', () => {
    const knights = rules.buildings.stable.levels[rules.units.knight.buildingLevel - 1].requiredRulerLevel;
    expect(unlockLadder().find((u) => u.level === knights)?.items).toContain('Knights (Stable Lv 3)');
  });
});

describe('nextUnlocks', () => {
  it('starts after the current level and stops at the count', () => {
    const next = nextUnlocks(5, 2);
    expect(next).toHaveLength(2);
    expect(next.every((u) => u.level > 5)).toBe(true);
  });
});
