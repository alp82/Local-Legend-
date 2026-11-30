import { describe, expect, it } from '@jest/globals';

import type { Kingdom } from '../kingdomApi';
import { rules, type UnitId } from '../rules.generated';
import { garrisonOf, UNIT_INFO, unitStatus } from '../units';

function kingdom(overrides: Partial<Kingdom> = {}): Kingdom {
  return {
    gameDay: '2026-11-16',
    buildings: { keep: 1, treasury: 0, walls: 0, barracks: 0 },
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

describe('UNIT_INFO', () => {
  it('describes every unit in the rules', () => {
    expect(Object.keys(UNIT_INFO).sort()).toEqual(Object.keys(rules.units).sort());
  });
});

describe('unitStatus', () => {
  it('locks Pikemen until the Barracks reaches their level, then makes them ready', () => {
    const lvl = rules.units.pikeman.buildingLevel;
    expect(unitStatus('pikeman', kingdom())).toEqual({ kind: 'locked', building: 'Barracks', level: lvl });
    expect(unitStatus('pikeman', kingdom({ buildings: { keep: 1, treasury: 0, walls: 0, barracks: lvl } }))).toEqual({ kind: 'ready' });
  });

  it('shows units the server cannot recruit yet as coming soon, with where they will train', () => {
    for (const id of ['archer', 'knight', 'battlemage', 'dragon'] as UnitId[]) {
      const u = rules.units[id];
      expect(unitStatus(id, kingdom())).toEqual({ kind: 'coming_soon', building: rules.buildings[u.building].name, level: u.buildingLevel });
    }
  });
});

describe('garrisonOf', () => {
  it('counts what the garrison holds, zero when absent', () => {
    expect(garrisonOf('pikeman', kingdom({ garrison: { pikeman: 12 } }))).toBe(12);
    expect(garrisonOf('pikeman', kingdom())).toBe(0);
  });
});
