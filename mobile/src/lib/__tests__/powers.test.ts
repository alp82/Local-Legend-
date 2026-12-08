import { describe, expect, it } from '@jest/globals';

import { circleRing, mapPowers, refusalText, spellRow, tradeRow, tradeTerms, zonesJson } from '../powers';
import type { Powers } from '../powersApi';
import { rules } from '../rules.generated';

const NONE: Powers = {
  tradeTickets: 0,
  tradingPostLevel: 0,
  crystalBoughtThisWeek: 0,
  gemsBoughtThisWeek: 0,
  mageGuildLevel: 0,
  lureCastToday: false,
  farSightCastToday: false,
  rallyReady: false,
  tomorrowOffers: null,
  beaconSlots: 0,
  beaconRadiusM: 0,
  beacons: [],
  wards: [],
  scries: [],
};
const rich = { gold: 1e6, wood: 1e4, stone: 1e4, crystal: 1e3, gems: 1e3 };
const broke = { gold: 0, wood: 0, stone: 0, crystal: 0, gems: 0 };

describe('tradeTerms', () => {
  it('follows the rules’ trading table at the Trading Post’s level', () => {
    const [l1, , , , l5] = rules.trading.levels;
    expect(tradeTerms('buy_crystal', 1)).toEqual({ give: { gold: l1.buy3CrystalGold }, get: { crystal: 3 } });
    expect(tradeTerms('swap_wood', 5)).toEqual({ give: { wood: l5.swapGive }, get: { stone: l5.swapGet } });
    expect(tradeTerms('sell_gem', 5)).toEqual({ give: { gems: 1 }, get: { gold: l5.sell1GemGold } });
  });
});

describe('tradeRow', () => {
  const post: Powers = { ...NONE, tradingPostLevel: 1, tradeTickets: 2 };

  it('is ready with a ticket and the goods', () => {
    expect(tradeRow('buy_crystal', post, rich)).toMatchObject({ ready: true, get: '3 crystal', note: 'Uses a ticket · 2 tickets left' });
  });

  it('says what is missing', () => {
    expect(tradeRow('sell_wood', post, broke)).toMatchObject({ ready: false, note: 'Missing 20 wood · 2 tickets left' });
  });

  it('needs a ticket', () => {
    expect(tradeRow('sell_wood', { ...post, tradeTickets: 0 }, rich).ready).toBe(false);
  });

  it('keeps to the weekly limits', () => {
    const limit = rules.trading.levels[0].weeklyCrystalLimit;
    expect(tradeRow('buy_crystal', { ...post, crystalBoughtThisWeek: limit }, rich)).toMatchObject({ ready: false });
    expect(tradeRow('buy_crystal', { ...post, crystalBoughtThisWeek: limit - 3 }, rich)).toMatchObject({ ready: true });
  });
});

describe('spellRow', () => {
  it('names the Mage Guild level a spell needs', () => {
    const row = spellRow('ward', { ...NONE, mageGuildLevel: 2 }, rich);
    expect(row.ready).toBe(false);
    expect(row.note).toContain(`Mage Guild level ${rules.spells.ward.mageGuildLevel}`);
  });

  it('casts Rally and Far Sight here, Scry and Ward on the map', () => {
    const guild = { ...NONE, mageGuildLevel: 5 };
    expect(spellRow('rally', guild, rich).note).toContain('Tap to cast');
    expect(spellRow('scry', guild, rich).note).toContain('on the map');
    expect(spellRow('lure', guild, rich).note).toContain('detour');
  });

  it('knows Lure is once a day and Rally waits for an army', () => {
    const guild = { ...NONE, mageGuildLevel: 5 };
    expect(spellRow('lure', { ...guild, lureCastToday: true }, rich).ready).toBe(false);
    expect(spellRow('rally', { ...guild, rallyReady: true }, rich).ready).toBe(false);
    expect(spellRow('farSight', { ...guild, farSightCastToday: true }, rich).ready).toBe(true);
  });

  it('says what is missing', () => {
    expect(spellRow('scry', { ...NONE, mageGuildLevel: 5 }, broke).note).toBe('Missing 1 crystal');
  });
});

describe('refusalText', () => {
  it('explains a refusal', () => {
    expect(refusalText({ ok: false, reason: 'not_enough', missing: { gems: 1 } })).toBe('Missing 1 gems.');
    expect(refusalText({ ok: false, reason: 'not_visited', radiusM: 400 })).toContain('400 m');
  });
});

describe('the map', () => {
  it('draws a closed circle of the right size', () => {
    const ring = circleRing(50, 20, 1000, 8);
    expect(ring).toHaveLength(9);
    expect(ring[0]).toEqual(ring[8]);
    expect((ring[0][1] - 50) * 111_320).toBeCloseTo(1000, 0);
  });

  it('draws beacons, Wards and Scry patches', () => {
    const powers: Powers = {
      ...NONE,
      beaconRadiusM: 400,
      beacons: [{ id: 1, lat: 50, lng: 20, placedAt: '', visitedThisWeek: false }],
      wards: [{ id: 2, lat: 50, lng: 20, radiusM: 1000, until: '' }],
    };
    const fc = JSON.parse(zonesJson(powers));
    expect(fc.features.map((f: { properties: { kind: string; faded: boolean } }) => [f.properties.kind, f.properties.faded])).toEqual([
      ['ward', false],
      ['beacon', true],
    ]);
  });

  it('offers what can be aimed at a point', () => {
    expect(mapPowers(null)).toEqual([]);
    expect(mapPowers({ ...NONE, mageGuildLevel: 2 })).toEqual(['scry']);
    expect(mapPowers({ ...NONE, mageGuildLevel: 3, beaconSlots: 1 })).toEqual(['scry', 'ward', 'beacon']);
  });
});
