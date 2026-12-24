import { describe, expect, it } from '@jest/globals';

import { attackOf, marchMinutes, previewBattle, previewReclaimMarch, unitsText } from '../army';
import type { ArmyRules } from '../armyApi';
import { RESOURCE_IDS, unitCost } from '../kingdom';
import type { Kingdom } from '../kingdomApi';
import { unlockLadder } from '../ruler';
import { rules, type UnitId } from '../rules.generated';
import {
  nextTierText,
  openTier,
  TIER_NAMES,
  TROOP_IDS,
  tierGain,
  tierNumeral,
  tierOf,
  troopId,
  troopName,
  troopStats,
  troopsTotal,
  unitOf,
} from '../troops';
import { garrisonAt, garrisonOf, recruitOutcome } from '../units';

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
const LATE = { stable: 0, mageGuild: 0, tradingPost: 0, cartographersGuild: 0, dawnGate: 0, grailWonder: 0 };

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

describe('Tier III in the rules', () => {
  it('opens each unit after its Tier II, within its building', () => {
    const at = (id: UnitId) => [rules.units[id].tier3.buildingLevel, rules.units[id].tier3.rulerLevel];
    expect(at('pikeman')).toEqual([4, 14]);
    expect(at('archer')).toEqual([3, 20]);
    expect(at('knight')).toEqual([5, 26]);
    expect(at('battlemage')).toEqual([5, 29]);
    expect(at('angel')).toEqual([3, 30]);
    for (const id of UNITS) {
      const u = rules.units[id];
      expect(u.tier3.buildingLevel).toBeGreaterThanOrEqual(u.tier2.buildingLevel);
      expect(u.tier3.buildingLevel).toBeLessThanOrEqual(rules.buildings[u.building].levels.length);
      expect(u.tier3.rulerLevel).toBeGreaterThan(u.tier2.rulerLevel);
    }
  });

  it('is the defensive tier: the same Attack, 2.5x Tier I Defense', () => {
    for (const id of UNITS) {
      const u = rules.units[id];
      expect(u.tier3.attack).toBe(u.tier2.attack);
      expect(u.tier3.defense).toBe(Math.round(u.defense * 2.5));
      expect(u.tier3.power).toBe(u.tier3.defense);
      expect(u.tier3.cost.gold).toBeGreaterThan(u.tier2.cost.gold);
    }
  });
});

describe('troop ids', () => {
  it('keeps Tier I under the unit id and the others with -2 and -3, as the server does', () => {
    expect(troopId('pikeman', 1)).toBe('pikeman');
    expect(troopId('pikeman', 2)).toBe('pikeman-2');
    expect(troopId('pikeman', 3)).toBe('pikeman-3');
    expect(unitOf('knight-2')).toBe('knight');
    expect(unitOf('knight-3')).toBe('knight');
    expect(tierOf('knight-3')).toBe(3);
    expect(tierOf('knight-2')).toBe(2);
    expect(tierOf('knight')).toBe(1);
    expect(TROOP_IDS).toHaveLength(UNITS.length * 3);
  });

  it('names Tier II and III troops by their own names, in plural unless one', () => {
    expect(troopName('pikeman')).toBe('Pikeman');
    expect(troopName('pikeman', 3)).toBe('Pikemen');
    expect(troopName('pikeman-2', 3)).toBe('Shieldwardens');
    expect(troopName('archer-2', 1)).toBe('Mist Ranger');
    expect(troopName('angel-2', 2)).toBe('Seraphim');
    expect(troopName('pikeman-3', 3)).toBe('Lionguards');
    expect(troopName('angel-3', 1)).toBe('Archangel');
    const names = UNITS.flatMap((u) => [rules.units[u].name, TIER_NAMES[2][u].one, TIER_NAMES[3][u].one]);
    expect(new Set(names).size).toBe(names.length);
    expect(([1, 2, 3] as const).map(tierNumeral)).toEqual(['I', 'II', 'III']);
  });

  it('says what a tier adds to the one before', () => {
    expect(tierGain('pikeman', 1)).toBeNull();
    expect(tierGain('pikeman', 2)).toEqual({ attack: 1, defense: 3 });
    expect(tierGain('knight', 2)).toEqual({ attack: 22, defense: 20 });
    expect(tierGain('knight', 3)).toEqual({ attack: 0, defense: 40 });
  });

  it('reads the stats of each tier', () => {
    expect(troopStats('pikeman')).toMatchObject({ attack: 2, defense: 6 });
    expect(troopStats('pikeman-2')).toMatchObject({ attack: 3, defense: 9, power: 9 });
    expect(troopStats('knight-2').attack).toBe(66);
    expect(troopStats('pikeman-3')).toMatchObject({ attack: 3, defense: 15, power: 15 });
  });

  it('adds up every tier, and ignores unknown keys', () => {
    expect(troopsTotal({ pikeman: 2, 'pikeman-2': 2, 'pikeman-3': 2 }, (s) => s.power)).toBe(2 * 6 + 2 * 9 + 2 * 15);
    expect(troopsTotal({ ['nobody' as never]: 5 }, (s) => s.power)).toBe(0);
  });
});

describe('openTier', () => {
  it('needs both the building level and the Ruler level', () => {
    expect(openTier('pikeman', { barracks: 1 }, 30)).toBe(1);
    expect(openTier('pikeman', { barracks: 2 }, 4)).toBe(1);
    expect(openTier('pikeman', { barracks: 2 }, 5)).toBe(2);
    expect(openTier('pikeman', { barracks: 4 }, 13)).toBe(2);
    expect(openTier('pikeman', { barracks: 3 }, 30)).toBe(2);
    expect(openTier('pikeman', { barracks: 4 }, 14)).toBe(3);
  });

  it('says what is still missing', () => {
    expect(nextTierText('pikeman', { barracks: 1 }, 1)).toBe('Shieldwardens at Barracks level 2 and Ruler level 5');
    expect(nextTierText('pikeman', { barracks: 2 }, 1)).toBe('Shieldwardens at Ruler level 5');
    expect(nextTierText('pikeman', { barracks: 1 }, 9)).toBe('Shieldwardens at Barracks level 2');
    expect(nextTierText('pikeman', { barracks: 2 }, 5)).toBe('Lionguards at Barracks level 4 and Ruler level 14');
    expect(nextTierText('pikeman', { barracks: 4 }, 5)).toBe('Lionguards at Ruler level 14');
    expect(nextTierText('pikeman', { barracks: 4 }, 14)).toBeNull();
  });
});

describe('costs', () => {
  it('prices recruits by tier', () => {
    expect(unitCost('pikeman', 3).gold).toBe(180);
    expect(unitCost('pikeman', 3, 2).gold).toBe(240);
    expect(unitCost('pikeman', 3, 3).gold).toBe(330);
  });
});

describe('garrison', () => {
  it('counts every tier, or one', () => {
    const k = kingdom({ garrison: { archer: 4, 'archer-2': 6, 'archer-3': 1 } });
    expect(garrisonOf('archer', k)).toBe(11);
    expect(garrisonAt('archer', 1, k)).toBe(4);
    expect(garrisonAt('archer', 2, k)).toBe(6);
  });
});

describe('outcomes', () => {
  const base = { economy: {} as never, kingdom: {} as never };

  it('names the tier recruited', () => {
    expect(recruitOutcome({ ...base, unit: 'pikeman', tier: 2, ok: true, duplicate: false, count: 3, cost: {} as never, garrison: 3 })).toBe(
      '3 Shieldwardens recruited. You now have 3.',
    );
    expect(recruitOutcome({ ...base, unit: 'pikeman', tier: 2, ok: false, reason: 'ruler_level', required: 5, current: 4 })).toBe(
      'Shieldwardens need Ruler level 5.',
    );
    expect(recruitOutcome({ ...base, unit: 'pikeman', tier: 2, ok: false, reason: 'needs_building', building: 'barracks', required: 2 })).toBe(
      'Shieldwardens need the Barracks at level 2.',
    );
  });

});

describe('armies with Tiers II and III', () => {
  it('attacks with each tier at its own Attack, as the server counts it', () => {
    expect(attackOf({ 'knight-2': 4 })).toBe(264);
    expect(attackOf({ pikeman: 10, 'pikeman-2': 10, 'archer-2': 10 })).toBe(260);
  });

  it('marches at the unit speed whatever the tier', () => {
    expect(marchMinutes({ 'knight-2': 2 }, 800, ARMY)).toBe(marchMinutes({ knight: 2 }, 800, ARMY));
    expect(marchMinutes({ 'knight-3': 2 }, 800, ARMY)).toBe(marchMinutes({ knight: 2 }, 800, ARMY));
  });

  it('never loses Mist Rangers or Sentinels either', () => {
    expect(previewBattle({ 'pikeman-3': 10, 'archer-3': 10 }, 1000, ARMY)).toMatchObject({ lost: { 'archer-3': 0 } });
    expect(previewBattle({ pikeman: 10, 'pikeman-2': 10, 'archer-2': 10 }, 1000, ARMY)).toMatchObject({
      won: false,
      lost: { pikeman: 3, 'pikeman-2': 3, 'archer-2': 0 },
    });
    expect(previewReclaimMarch({ 'archer-2': 100 }, 30, ARMY)).toMatchObject({ lost: { 'archer-2': 0 } });
  });

  it('names each tier in the army line', () => {
    expect(unitsText({ pikeman: 3, 'pikeman-2': 2 })).toContain('Shieldwardens');
  });
});

describe('unlock ladder', () => {
  it('lists each tier at its Ruler level, by its own name', () => {
    const at = (level: number) => unlockLadder().find((u) => u.level === level)?.items ?? [];
    expect(at(5)).toContain('Shieldwardens (Barracks Lv 2)');
    expect(at(11)).toContain('Mist Rangers (Archery Range Lv 2)');
    expect(at(17)).toContain('Dawn Riders (Stable Lv 4)');
    expect(at(23)).toContain('Stormcallers (Mage Guild Lv 5)');
    expect(at(27)).toContain('Seraphim (Order of the Dawn Lv 2)');
    expect(at(14)).toContain('Lionguards (Barracks Lv 4)');
    expect(at(20)).toContain('Sentinels (Archery Range Lv 3)');
    expect(at(26)).toContain('Paladins (Stable Lv 5)');
    expect(at(29)).toContain('Wardweavers (Mage Guild Lv 5)');
    expect(at(30)).toContain('Archangels (Order of the Dawn Lv 3)');
  });
});
