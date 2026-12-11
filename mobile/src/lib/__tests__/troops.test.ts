import { describe, expect, it } from '@jest/globals';

import { attackOf, marchMinutes, previewBattle, previewReclaimMarch, unitsText } from '../army';
import type { ArmyRules } from '../armyApi';
import { affordableUpgrades, RESOURCE_IDS, unitCost, upgradeCost } from '../kingdom';
import type { Kingdom } from '../kingdomApi';
import { unlockLadder } from '../ruler';
import { rules, type UnitId } from '../rules.generated';
import {
  openTier,
  TROOP_IDS,
  tier2NeedsText,
  tierOf,
  troopId,
  troopName,
  troopStats,
  troopsTotal,
  unitOf,
} from '../troops';
import { garrisonAt, garrisonOf, recruitOutcome, upgradeOutcome } from '../units';

const UNITS = Object.keys(rules.units) as UnitId[];

const ARMY: ArmyRules = {
  unitSpeedKmh: { pikeman: 4, archer: 4, knight: 8, battlemage: 4, angel: 12 },
  winLossScale: 0.25,
  winLossMin: 0.03,
  winLossMax: 0.25,
  defeatLoss: 0.35,
  neverLost: ['archer'],
  leadRadiusM: 100,
  leadBonus: 0.25,
  reclaimRadiusM: 150,
  reclaimAttackPerCell: 3,
  reclaimLoss: 0.05,
};

const NONE = { keep: 1, treasury: 0, walls: 0, barracks: 0, archeryRange: 0, watchtower: 0, tavern: 0 };
const LATE = { stable: 0, mageGuild: 0, tradingPost: 0, cartographersGuild: 0, orderOfTheDawn: 0, dawnGate: 0, grailWonder: 0 };

function kingdom(overrides: Partial<Kingdom> = {}): Kingdom {
  return {
    gameDay: '2026-12-14',
    buildings: { ...NONE, ...LATE },
    buildsToday: 0,
    buildsPerDay: 1,
    nextBuildAt: null,
    caps: null,
    garrison: {},
    recruits: {},
    nextRecruitsAt: '2026-12-21T03:00:00Z',
    ...overrides,
  };
}

const balances = (gold: number, gems = 0) => ({ ...Object.fromEntries(RESOURCE_IDS.map((id) => [id, 0])), gold, gems }) as never;

describe('Tier II rules', () => {
  it('opens each unit at the building and Ruler levels agreed', () => {
    const at = (id: UnitId) => [rules.units[id].tier2.buildingLevel, rules.units[id].tier2.rulerLevel];
    expect(at('pikeman')).toEqual([2, 5]);
    expect(at('archer')).toEqual([2, 11]);
    expect(at('knight')).toEqual([4, 17]);
    expect(at('battlemage')).toEqual([5, 23]);
    expect(at('angel')).toEqual([2, 27]);
  });

  it('gives 1.5x Attack and Defense, with power equal to Defense', () => {
    for (const id of UNITS) {
      const u = rules.units[id];
      expect(u.tier2.attack).toBe(Math.round(u.attack * 1.5));
      expect(u.tier2.defense).toBe(Math.round(u.defense * 1.5));
      expect(u.tier2.power).toBe(u.tier2.defense);
    }
  });

  it('prices the upgrade at the difference, so Tier I plus the upgrade costs what Tier II does', () => {
    for (const id of UNITS) {
      const u = rules.units[id];
      for (const r of RESOURCE_IDS) expect(u.cost[r] + u.tier2.upgradeCost[r]).toBe(u.tier2.cost[r]);
    }
    expect(rules.units.pikeman.tier2.upgradeCost.gold).toBe(20);
    expect(rules.units.archer.tier2.upgradeCost.gold).toBe(50);
    expect(rules.units.knight.tier2.upgradeCost.gold).toBe(150);
    expect(rules.units.battlemage.tier2.upgradeCost.gold).toBe(250);
    expect(rules.units.angel.tier2.upgradeCost).toMatchObject({ gold: 1000, gems: 1 });
  });

  it('places the Tier II building level within the building', () => {
    for (const id of UNITS) {
      const u = rules.units[id];
      expect(u.tier2.buildingLevel).toBeGreaterThanOrEqual(u.buildingLevel);
      expect(u.tier2.buildingLevel).toBeLessThanOrEqual(rules.buildings[u.building].levels.length);
    }
  });
});

describe('troop ids', () => {
  it('keeps Tier I under the unit id and Tier II with -2, as the server does', () => {
    expect(troopId('pikeman', 1)).toBe('pikeman');
    expect(troopId('pikeman', 2)).toBe('pikeman-2');
    expect(unitOf('knight-2')).toBe('knight');
    expect(tierOf('knight-2')).toBe(2);
    expect(tierOf('knight')).toBe(1);
    expect(TROOP_IDS).toHaveLength(UNITS.length * 2);
  });

  it('names troops with their tier, in plural unless one', () => {
    expect(troopName('pikeman')).toBe('Pikeman');
    expect(troopName('pikeman-2', 3)).toBe('Pikemen II');
    expect(troopName('archer-2', 1)).toBe('Archer II');
  });

  it('reads the stats of each tier', () => {
    expect(troopStats('pikeman')).toMatchObject({ attack: 2, defense: 6 });
    expect(troopStats('pikeman-2')).toMatchObject({ attack: 3, defense: 9, power: 9 });
    expect(troopStats('knight-2').attack).toBe(66);
  });

  it('adds up both tiers, and ignores unknown keys', () => {
    expect(troopsTotal({ pikeman: 2, 'pikeman-2': 2 }, (s) => s.power)).toBe(2 * 6 + 2 * 9);
    expect(troopsTotal({ ['nobody' as never]: 5 }, (s) => s.power)).toBe(0);
  });
});

describe('openTier', () => {
  it('needs both the building level and the Ruler level', () => {
    expect(openTier('pikeman', { barracks: 1 }, 30)).toBe(1);
    expect(openTier('pikeman', { barracks: 2 }, 4)).toBe(1);
    expect(openTier('pikeman', { barracks: 2 }, 5)).toBe(2);
  });

  it('says what is still missing', () => {
    expect(tier2NeedsText('pikeman', { barracks: 1 }, 1)).toBe('Tier II at Barracks level 2 and Ruler level 5');
    expect(tier2NeedsText('pikeman', { barracks: 2 }, 1)).toBe('Tier II at Ruler level 5');
    expect(tier2NeedsText('pikeman', { barracks: 1 }, 9)).toBe('Tier II at Barracks level 2');
    expect(tier2NeedsText('pikeman', { barracks: 2 }, 5)).toBeNull();
  });
});

describe('costs', () => {
  it('prices recruits by tier and upgrades by the difference', () => {
    expect(unitCost('pikeman', 3).gold).toBe(180);
    expect(unitCost('pikeman', 3, 2).gold).toBe(240);
    expect(upgradeCost('pikeman', 3).gold).toBe(60);
    expect(upgradeCost('angel', 2)).toMatchObject({ gold: 2000, gems: 2 });
  });

  it('upgrades only Tier I units at home, as far as the gold goes, and only once Tier II is open', () => {
    const k = kingdom({ garrison: { pikeman: 5, 'pikeman-2': 4 } });
    expect(affordableUpgrades('pikeman', k, balances(1000), 2)).toBe(5);
    expect(affordableUpgrades('pikeman', k, balances(60), 2)).toBe(3);
    expect(affordableUpgrades('pikeman', k, balances(1000), 1)).toBe(0);
    expect(affordableUpgrades('angel', kingdom({ garrison: { angel: 3 } }), balances(10000, 1), 2)).toBe(1);
  });
});

describe('garrison', () => {
  it('counts both tiers, or one', () => {
    const k = kingdom({ garrison: { archer: 4, 'archer-2': 6 } });
    expect(garrisonOf('archer', k)).toBe(10);
    expect(garrisonAt('archer', 1, k)).toBe(4);
    expect(garrisonAt('archer', 2, k)).toBe(6);
  });
});

describe('outcomes', () => {
  const base = { economy: {} as never, kingdom: {} as never };

  it('names the tier recruited', () => {
    expect(recruitOutcome({ ...base, unit: 'pikeman', tier: 2, ok: true, duplicate: false, count: 3, cost: {} as never, garrison: 3 })).toBe(
      '3 Pikemen II recruited. You now have 3.',
    );
    expect(recruitOutcome({ ...base, unit: 'pikeman', tier: 2, ok: false, reason: 'ruler_level', required: 5, current: 4 })).toBe(
      'Pikemen II need Ruler level 5.',
    );
    expect(recruitOutcome({ ...base, unit: 'pikeman', tier: 2, ok: false, reason: 'needs_building', building: 'barracks', required: 2 })).toBe(
      'Pikemen II need the Barracks at level 2.',
    );
  });

  it('reports an upgrade', () => {
    expect(upgradeOutcome({ ...base, unit: 'pikeman', ok: true, duplicate: false, count: 2, cost: {} as never, garrison: 5 })).toBe(
      '2 Pikemen upgraded to Tier II. You now have 5 Pikemen II.',
    );
    expect(upgradeOutcome({ ...base, unit: 'archer', ok: false, reason: 'not_enough_units', available: 1 })).toBe('Only 1 Archer is home to upgrade.');
    expect(upgradeOutcome({ ...base, unit: 'archer', ok: false, reason: 'ruler_level', required: 11, current: 3 })).toBe('Tier II needs Ruler level 11.');
  });
});

describe('armies with Tier II', () => {
  it('attacks with each tier at its own Attack, as the server counts it', () => {
    expect(attackOf({ 'knight-2': 4 })).toBe(264);
    expect(attackOf({ pikeman: 10, 'pikeman-2': 10, 'archer-2': 10 })).toBe(260);
  });

  it('marches at the unit speed whatever the tier', () => {
    expect(marchMinutes({ 'knight-2': 2 }, 800, ARMY)).toBe(marchMinutes({ knight: 2 }, 800, ARMY));
  });

  it('never loses Archers II either', () => {
    expect(previewBattle({ pikeman: 10, 'pikeman-2': 10, 'archer-2': 10 }, 1000, ARMY)).toMatchObject({
      won: false,
      lost: { pikeman: 3, 'pikeman-2': 3, 'archer-2': 0 },
    });
    expect(previewReclaimMarch({ 'archer-2': 100 }, 30, ARMY)).toMatchObject({ lost: { 'archer-2': 0 } });
  });

  it('writes the tier in the army line', () => {
    expect(unitsText({ pikeman: 3, 'pikeman-2': 2 })).toContain('Pikemen II');
  });
});

describe('unlock ladder', () => {
  it('lists each Tier II at its Ruler level', () => {
    const at = (level: number) => unlockLadder().find((u) => u.level === level)?.items ?? [];
    expect(at(5)).toContain('Pikemen II (Barracks Lv 2)');
    expect(at(11)).toContain('Archers II (Archery Range Lv 2)');
    expect(at(17)).toContain('Knights II (Stable Lv 4)');
    expect(at(23)).toContain('Battlemages II (Mage Guild Lv 5)');
    expect(at(27)).toContain('Angels II (Dawn Gate Lv 2)');
  });
});
