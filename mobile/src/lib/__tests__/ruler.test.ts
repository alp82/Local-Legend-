import { describe, expect, it } from '@jest/globals';

import { nextUnlocks, unlockLadder, weekGoalLine } from '../ruler';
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

describe('weekGoalLine', () => {
  const goals = rules.xp.weeklyGoals;

  it('names the next goal, its XP, and the km left, rounded up', () => {
    const week = { km: 12.34, goals: goals.map((g) => ({ ...g, done: 12.34 >= g.km })) };
    expect(weekGoalLine(week)).toBe(`12.3 km this week · 7.7 km to the ${goals[1].km} km goal (+${goals[1].xp} XP)`);
    expect(weekGoalLine({ km: 9.96, goals: goals.map((g) => ({ ...g, done: false })) })).toBe(
      `9.9 km this week · 0.1 km to the ${goals[0].km} km goal (+${goals[0].xp} XP)`,
    );
  });

  it('says when every goal is reached', () => {
    expect(weekGoalLine({ km: 45, goals: goals.map((g) => ({ ...g, done: true })) })).toBe('45.0 km this week · every weekly goal reached');
  });
});
