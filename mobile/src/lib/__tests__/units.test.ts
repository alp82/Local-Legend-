import { describe, expect, it } from '@jest/globals';

import type { Kingdom } from '../kingdomApi';
import { rules, type UnitId } from '../rules.generated';
import { garrisonOf, recruitOutcome, UNIT_INFO, unitStatus } from '../units';

/** The buildings past the first seven, all empty. */
const LATE = { stable: 0, mageGuild: 0, tradingPost: 0, cartographersGuild: 0, dawnGate: 0, grailWonder: 0 };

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

describe('UNIT_INFO', () => {
  it('describes every unit in the rules', () => {
    expect(Object.keys(UNIT_INFO).sort()).toEqual(Object.keys(rules.units).sort());
  });

  it('gives every unit its own line at each tier', () => {
    const lines = Object.values(UNIT_INFO).flatMap((u) => [u.about[1], u.about[2], u.about[3]]);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('says about Lionguards, Seraphim and Archangels what the rules say', () => {
    const units = Object.values(rules.units);
    const perGold = (u: (typeof units)[number]) => [u.defense / u.cost.gold, u.tier2.defense / u.tier2.cost.gold, u.tier3.defense / u.tier3.cost.gold];
    expect(Math.max(...units.flatMap(perGold))).toBe(perGold(rules.units.pikeman)[2]);
    expect(rules.units.angel.tier2.attack / rules.units.angel.attack).toBe(1.5);
    expect(Math.max(...units.map((u) => u.tier3.attack))).toBe(rules.units.angel.tier3.attack);
    expect(Math.max(...units.map((u) => u.tier3.defense))).toBe(rules.units.angel.tier3.defense);
    expect(Math.round(rules.units.angel.defense / rules.units.knight.defense)).toBeGreaterThanOrEqual(6);
  });
});

describe('unitStatus', () => {
  it('locks Pikemen until the Barracks reaches their level, then makes them ready', () => {
    const lvl = rules.units.pikeman.buildingLevel;
    expect(unitStatus('pikeman', kingdom())).toEqual({ kind: 'locked', building: 'Barracks', level: lvl });
    expect(unitStatus('pikeman', kingdom({ buildings: { keep: 1, treasury: 0, walls: 0, barracks: lvl, archeryRange: 0, watchtower: 0, tavern: 0, ...LATE } }))).toEqual({ kind: 'ready' });
  });

  it('trains Archers at the Archery Range from its first level', () => {
    expect(rules.units.archer.building).toBe('archeryRange');
    expect(unitStatus('archer', kingdom())).toEqual({ kind: 'locked', building: 'Archery Range', level: 1 });
    expect(unitStatus('archer', kingdom({ buildings: { keep: 1, treasury: 0, walls: 0, barracks: 0, archeryRange: 1, watchtower: 0, tavern: 0, ...LATE } }))).toEqual({
      kind: 'ready',
    });
  });

  it('trains each unit at its own building: only Pikemen at the Barracks', () => {
    const at = (id: UnitId) => [rules.units[id].building, rules.units[id].buildingLevel];
    expect(at('pikeman')).toEqual(['barracks', 1]);
    expect(at('archer')).toEqual(['archeryRange', 1]);
    expect(at('knight')).toEqual(['stable', 3]);
    expect(at('battlemage')).toEqual(['mageGuild', 5]);
    expect(at('angel')).toEqual(['dawnGate', 1]);
    expect(rules.buildings.tradingPost.unlockRulerLevel).toBe(5);
  });

  it('lets every unit be recruited, once its building is high enough', () => {
    for (const id of ['knight', 'battlemage', 'angel'] as UnitId[]) {
      const u = rules.units[id];
      expect(unitStatus(id, kingdom())).toEqual({ kind: 'locked', building: rules.buildings[u.building].name, level: u.buildingLevel });
      const built = { ...kingdom().buildings, [u.building]: u.buildingLevel };
      expect(unitStatus(id, kingdom({ buildings: built }))).toEqual({ kind: 'ready' });
    }
  });

  it('gives melee units more Defense than ranged and magic ones', () => {
    const d = (id: UnitId) => rules.units[id].defense;
    expect(d('pikeman')).toBeGreaterThan(d('archer'));
    expect(d('knight')).toBeGreaterThan(d('battlemage'));
    expect(d('knight')).toBeGreaterThan(d('archer'));
    for (const id of Object.keys(rules.units) as UnitId[]) expect(rules.units[id].power).toBe(d(id));
  });
});

describe('garrisonOf', () => {
  it('counts what the garrison holds, zero when absent', () => {
    expect(garrisonOf('pikeman', kingdom({ garrison: { pikeman: 12 } }))).toBe(12);
    expect(garrisonOf('pikeman', kingdom())).toBe(0);
  });
});

describe('recruitOutcome', () => {
  it('names the unit in plural and its building', () => {
    const base = { economy: {} as never, kingdom: {} as never };
    expect(recruitOutcome({ ...base, unit: 'archer', ok: true, duplicate: false, count: 3, cost: {} as never, garrison: 5 })).toBe(
      '3 Archers recruited. You now have 5.',
    );
    expect(recruitOutcome({ ...base, unit: 'pikeman', ok: false, reason: 'needs_building', building: 'barracks', required: 1 })).toBe(
      'Build the Barracks to recruit Pikemen.',
    );
  });
});
