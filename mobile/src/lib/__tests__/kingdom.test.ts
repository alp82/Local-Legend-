import { describe, expect, it } from '@jest/globals';

import {
  affordablePikemen,
  artTier,
  nextLook,
  constructionsReady,
  formatResources,
  nextLevel,
  pikemenCost,
  shortfall,
  weeklyPikemen,
  weeklyRecruits,
} from '../kingdom';
import type { Kingdom } from '../kingdomApi';
import { rules, type Resources } from '../rules.generated';

/** The buildings past the first seven, all empty. */
const LATE = { stable: 0, mageGuild: 0, tradingPost: 0, cartographersGuild: 0, orderOfTheDawn: 0, dawnGate: 0, grailWonder: 0 };

function kingdom(overrides: Partial<Kingdom> = {}): Kingdom {
  return {
    gameDay: '2026-11-16',
    buildings: { keep: 1, treasury: 0, walls: 0, barracks: 0, archeryRange: 0, watchtower: 0, tavern: 0, ...LATE },
    buildsToday: 0,
    buildsPerDay: 1,
    nextBuildAt: null,
    caps: null,
    garrison: {},
    recruits: { pikeman: { lastWeek: 0, thisWeek: 0, available: 0 } },
    nextRecruitsAt: '2026-11-23T03:00:00Z',
    ...overrides,
  };
}

const rich: Resources = { gold: 1e6, wood: 1e4, stone: 1e4, crystal: 1e3, gems: 1e3 };
const start: Resources = { ...rules.startingResources, gold: rules.startingResources.gold + 300 };

describe('nextLevel', () => {
  it('previews the next level from the rules', () => {
    const next = nextLevel('treasury', kingdom(), start, 1);
    expect(next).toEqual({
      level: 1,
      cost: rules.buildings.treasury.levels[0].cost,
      constructionXp: rules.buildings.treasury.levels[0].constructionXp,
      blocker: null,
    });
  });

  it('applies the Ruler level, then the Keep level, then the daily limit, then the cost', () => {
    const k = kingdom({ buildings: { keep: 1, treasury: 1, walls: 0, barracks: 0, archeryRange: 0, watchtower: 0, tavern: 0, ...LATE } });
    expect(nextLevel('keep', k, rich, 1)?.blocker).toEqual({ reason: 'ruler_level', required: 4 });
    expect(nextLevel('treasury', k, rich, 4)?.blocker).toEqual({ reason: 'keep_level', required: 2 });
    const used = kingdom({ buildsToday: 1, nextBuildAt: '2026-11-17T03:00:00Z' });
    expect(nextLevel('walls', used, rich, 1)?.blocker).toEqual({ reason: 'daily_limit', nextBuildAt: '2026-11-17T03:00:00Z' });
    expect(nextLevel('walls', kingdom(), { ...start, stone: 10 }, 1)?.blocker).toEqual({
      reason: 'not_enough',
      missing: { stone: 6 },
    });
  });

  it('takes 10% off wood and stone for the Builder', () => {
    const cost = rules.buildings.walls.levels[0].cost;
    const next = nextLevel('walls', kingdom(), { ...start, stone: 10 }, 1, 'builder');
    expect(next?.cost).toEqual({ ...cost, wood: Math.round(cost.wood * 0.9), stone: Math.round(cost.stone * 0.9) });
    expect(next?.blocker).toEqual(cost.stone * 0.9 > 10 ? { reason: 'not_enough', missing: { stone: Math.round(cost.stone * 0.9) - 10 } } : null);
    expect(nextLevel('walls', kingdom(), start, 1, 'warden')?.cost).toEqual(cost);
  });

  it('returns null at the top level', () => {
    const k = kingdom({ buildings: { keep: 10, treasury: 0, walls: 0, barracks: 7, archeryRange: 0, watchtower: 0, tavern: 0, ...LATE } });
    expect(nextLevel('barracks', k, rich, 30)).toBeNull();
    expect(nextLevel('keep', k, rich, 30)).toBeNull();
  });
});

describe('Pikemen', () => {
  it('costs the unit cost from the rules per Pikeman', () => {
    expect(pikemenCost(10)).toEqual({ gold: 600, wood: 0, stone: 0, crystal: 0, gems: 0 });
  });

  it('limits recruiting by the recruits available and the gold', () => {
    const k = kingdom({
      buildings: { keep: 1, treasury: 0, walls: 0, barracks: 1, archeryRange: 0, watchtower: 0, tavern: 0, ...LATE },
      recruits: { pikeman: { lastWeek: 4, thisWeek: 14, available: 18 } },
    });
    expect(affordablePikemen(k, rich)).toBe(18);
    expect(affordablePikemen(k, { ...rich, gold: 125 })).toBe(2);
    expect(affordablePikemen(kingdom(), rich)).toBe(0);
  });
});

describe('helpers', () => {
  it('reports what a cost is missing', () => {
    expect(shortfall(start, rules.buildings.treasury.levels[0].cost)).toBeNull();
    expect(shortfall({ ...start, gold: 99.5 }, { ...start, gold: 100 })).toEqual({ gold: 1 });
  });

  it('shows the first upgrade, then the third painting in the upper half of the levels', () => {
    expect([1, 2, 3, 4, 5].map((l) => artTier(l, 5))).toEqual([1, 2, 2, 3, 3]);
    expect([1, 2, 3, 4, 5, 6, 7].map((l) => artTier(l, 7))).toEqual([1, 2, 2, 2, 3, 3, 3]);
    expect([0, 1, 2, 5, 6, 10].map((l) => artTier(l, 10))).toEqual([1, 1, 2, 2, 3, 3]);
  });

  it('says which upgrade brings the next painting: the castle’s are levels 2 and 6', () => {
    const { maxLevel } = rules.buildings.keep;
    expect(maxLevel).toBe(10);
    expect([1, 2, 5, 6, 10].map((l) => nextLook(l, maxLevel))).toEqual([2, 6, 6, null, null]);
    expect([0, 1, 2, 3].map((l) => nextLook(l, 5))).toEqual([2, 2, 4, 4]);
    expect(nextLook(2, 1)).toBeNull();
  });

  it('formats non-zero amounts', () => {
    expect(formatResources({ gold: 2400, wood: 8, stone: 0 })).toBe('2,400 gold, 8 wood');
    expect(formatResources({ gold: 0 })).toBe('free');
    expect(formatResources({ crystal: 1, gems: 1 })).toBe('1 crystal, 1 gem');
    expect(formatResources({ gems: 2 })).toBe('2 gems');
  });
});

describe('weeklyPikemen', () => {
  const unit = rules.units.pikeman;
  it('is zero before the Barracks can recruit', () => {
    expect(weeklyPikemen(unit.buildingLevel - 1)).toBe(0);
  });
  it('is the base at the unlock level and grows by the bonus share per level above it', () => {
    expect(weeklyPikemen(unit.buildingLevel)).toBe(unit.recruitsPerWeek);
    expect(weeklyPikemen(unit.buildingLevel + 2)).toBe(
      Math.round(unit.recruitsPerWeek * (1 + 2 * rules.recruitment.barracksBonusPerLevel)),
    );
  });
});

describe('weeklyRecruits', () => {
  it('counts Archers from the Archery Range level, with the same bonus per level', () => {
    const unit = rules.units.archer;
    expect(weeklyRecruits('archer', 0)).toBe(0);
    expect(weeklyRecruits('archer', 1)).toBe(unit.recruitsPerWeek);
    expect(weeklyRecruits('archer', 3)).toBe(Math.round(unit.recruitsPerWeek * (1 + 2 * rules.recruitment.barracksBonusPerLevel)));
  });

  it('counts Angels from the Dawn Gate: 1, 2 or 3 a week by its level', () => {
    expect([0, 1, 2, 3].map((l) => weeklyRecruits('angel', l))).toEqual([0, 1, 2, 3]);
  });

  it('counts Knights from a level 3 Stable', () => {
    expect([2, 3, 5].map((l) => weeklyRecruits('knight', l))).toEqual([0, 5, 8]);
  });
});

describe('constructionsReady', () => {
  it('counts down the founding day', () => {
    expect(constructionsReady(kingdom({ foundingDay: true, buildsPerDay: 3 }))).toBe('First day: 3 builds left');
    expect(constructionsReady(kingdom({ foundingDay: true, buildsPerDay: 3, buildsToday: 2 }))).toBe('First day: 1 build left');
    expect(constructionsReady(kingdom({ foundingDay: true, buildsPerDay: 3, buildsToday: 3 }))).toBeNull();
  });

  it('says how many are ready on other days', () => {
    expect(constructionsReady(kingdom())).toBe('You can build today');
    expect(constructionsReady(kingdom({ buildsPerDay: 2 }))).toBe('You can build 2 times today');
    expect(constructionsReady(kingdom({ buildsToday: 1 }))).toBeNull();
  });
});
