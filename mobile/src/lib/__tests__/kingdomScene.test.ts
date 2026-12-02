import { describe, expect, it } from '@jest/globals';

import type { Kingdom } from '../kingdomApi';
import { SCENE, SPOTS, spotState } from '../kingdomScene';
import { type BuildingId, rules, type Resources } from '../rules.generated';

function kingdom(overrides: Partial<Kingdom> = {}): Kingdom {
  return {
    gameDay: '2026-11-16',
    buildings: { keep: 1, treasury: 0, walls: 0, barracks: 0, archeryRange: 0, watchtower: 0, tavern: 0 },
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
const broke: Resources = { gold: 0, wood: 0, stone: 0, crystal: 0, gems: 0 };

describe('SPOTS', () => {
  it('places every building but the three latest once, inside the scene', () => {
    const ids = SPOTS.map((s) => s.building);
    expect(new Set(ids).size).toBe(ids.length);
    const placed = new Set<BuildingId>(ids);
    const missing = (Object.keys(rules.buildings) as BuildingId[]).filter((b) => !placed.has(b));
    expect(missing.sort()).toEqual(['dawnGate', 'grailWonder', 'orderOfTheDawn']);
    for (const s of SPOTS) {
      expect(s.x).toBeGreaterThan(0);
      expect(s.x).toBeLessThan(SCENE.width);
      expect(s.y).toBeGreaterThan(0);
      expect(s.y).toBeLessThan(SCENE.height);
    }
  });
});

describe('spotState', () => {
  it('offers an empty, unlocked plot to build, ready when it can be built now', () => {
    expect(spotState('treasury', kingdom(), rich, 1)).toEqual({ kind: 'build', ready: true });
    expect(spotState('treasury', kingdom(), broke, 1)).toEqual({ kind: 'build', ready: false });
    expect(spotState('treasury', kingdom({ buildsToday: 1 }), rich, 1)).toEqual({ kind: 'build', ready: false });
  });

  it('shows a standing building with its level and whether it can be upgraded now', () => {
    const k = kingdom({ buildings: { keep: 2, treasury: 1, walls: 0, barracks: 0, archeryRange: 0, watchtower: 0, tavern: 0 } });
    expect(spotState('treasury', k, rich, 5)).toEqual({
      kind: 'built',
      level: 1,
      maxLevel: rules.buildings.treasury.maxLevel,
      upgradeReady: true,
    });
    expect(spotState('treasury', k, broke, 5)).toMatchObject({ kind: 'built', upgradeReady: false });
  });

  it('can never upgrade a building at its top level', () => {
    const max = rules.buildings.walls.maxLevel;
    const k = kingdom({ buildings: { keep: 10, treasury: 0, walls: max, barracks: 0, archeryRange: 0, watchtower: 0, tavern: 0 } });
    expect(spotState('walls', k, rich, 30)).toMatchObject({ kind: 'built', level: max, upgradeReady: false });
  });

  it('locks a building until the Ruler reaches its level', () => {
    const required = rules.buildings.watchtower.unlockRulerLevel;
    expect(spotState('watchtower', kingdom(), rich, required - 1)).toEqual({ kind: 'locked', reason: 'ruler_level', required });
  });

  it('keeps a building the game cannot build yet locked as coming soon, even once unlocked', () => {
    const required = rules.buildings.stable.unlockRulerLevel;
    expect(spotState('stable', kingdom(), rich, 30)).toEqual({ kind: 'locked', reason: 'coming_soon', required });
  });

  it('lets the Watchtower and the Tavern be built from their Ruler level', () => {
    for (const b of ['watchtower', 'tavern'] as const) {
      expect(spotState(b, kingdom(), rich, rules.buildings[b].unlockRulerLevel)).toEqual({ kind: 'build', ready: true });
    }
  });
});

describe('the Archery Range', () => {
  it('has a plot, locked until Ruler level 3, then ready to build', () => {
    expect(SPOTS.some((s) => s.building === 'archeryRange')).toBe(true);
    const required = rules.buildings.archeryRange.unlockRulerLevel;
    expect(required).toBe(3);
    expect(spotState('archeryRange', kingdom(), rich, required - 1)).toEqual({ kind: 'locked', reason: 'ruler_level', required });
    expect(spotState('archeryRange', kingdom(), rich, required)).toEqual({ kind: 'build', ready: true });
  });
});
