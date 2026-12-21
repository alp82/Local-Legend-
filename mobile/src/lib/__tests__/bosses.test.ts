import { describe, expect, it } from '@jest/globals';

import type { Artifact, Bosses, BossSpot } from '../bossApi';
import {
  ARTIFACTS,
  artifactGives,
  artifactLine,
  BOSSES,
  bossJson,
  bossStatus,
  bossWhen,
  canMerge,
  damageOf,
  distanceText,
  gradeOf,
  inReach,
  metersBetween,
  nearestSpot,
  oddsOf,
  RING_FROM,
  ringMs,
  ringPath,
  shareMerged,
  spotName,
} from '../bosses';

const rules = { strikes: 5, grades: { miss: 0.5, good: 1, perfect: 1.5 }, radiusM: 100, accuracyM: 50, weakBonus: 0.5, mergePieces: 3, maxStars: 3 };
const HOUR = 3_600_000;
const SAT = Date.parse('2026-12-26T04:00:00Z');
const MON = SAT + 48 * HOUR;
const week = { opensAt: new Date(SAT).toISOString(), closesAt: new Date(MON).toISOString(), fight: null };

const spot = (id: number, lng: number, lat: number, extra: Partial<BossSpot> = {}): BossSpot => ({ id, slot: id, kind: 'park', name: null, lng, lat, distanceM: 0, ...extra });
const horn = (extra: Partial<Artifact> = {}): Artifact => ({ id: 'rhinoHorn', boss: 'brute', pieces: 0, stars: 0, share: 0, each: 0.03, great: [0.2, 0.28, 0.35], ...extra });

describe('the bosses’ rhythms', () => {
  it('give every boss five strikes on its picture, each long enough to see coming', () => {
    for (const info of Object.values(BOSSES)) {
      expect(info.moves).toHaveLength(rules.strikes);
      expect(info.perfectMs).toBeLessThan(info.goodMs);
      for (const m of info.moves) {
        expect(m.x).toBeGreaterThan(0.15);
        expect(m.x).toBeLessThan(0.85);
        expect(m.y).toBeGreaterThan(0.15);
        expect(m.y).toBeLessThan(0.85);
        expect(m.ms).toBeGreaterThanOrEqual(800);
      }
    }
  });

  it('close every ring onto its target exactly when a perfect strike is due', () => {
    for (const info of Object.values(BOSSES)) {
      for (const move of info.moves) {
        const { inputRange, outputRange } = ringPath(info, move);
        expect(inputRange[0]).toBe(0);
        expect(inputRange[inputRange.length - 1]).toBe(1);
        inputRange.slice(1).forEach((t, i) => expect(t).toBeGreaterThan(inputRange[i]));
        expect(outputRange[0]).toBe(RING_FROM);
        // At the moment it's due, the ring is the target's size.
        const due = inputRange.indexOf(move.ms / ringMs(info, move));
        expect(due).toBe(inputRange.length - 2);
        expect(outputRange[due]).toBe(1);
        // Afterwards it goes on shrinking a little, until the strike can't be good anymore.
        expect(outputRange[outputRange.length - 1]).toBeLessThan(1);
        expect(outputRange[outputRange.length - 1]).toBeGreaterThanOrEqual(0.35);
      }
    }
  });

  it('grade a strike by how far off it is, early or late', () => {
    const info = BOSSES.brute;
    const move = info.moves[0];
    expect(gradeOf(info, move, move.ms)).toBe('perfect');
    expect(gradeOf(info, move, move.ms - info.perfectMs)).toBe('perfect');
    expect(gradeOf(info, move, move.ms + info.perfectMs + 1)).toBe('good');
    expect(gradeOf(info, move, move.ms - info.goodMs)).toBe('good');
    expect(gradeOf(info, move, move.ms + info.goodMs + 1)).toBe('miss');
    expect(gradeOf(info, move, 200)).toBe('miss');
  });

  it('let a ring stay exactly as long as a strike can still be good', () => {
    const info = BOSSES.elder;
    const move = info.moves[1];
    expect(ringMs(info, move)).toBe(move.ms + info.goodMs);
    expect(gradeOf(info, move, ringMs(info, move))).toBe('good');
  });
});

describe('the fight', () => {
  it('counts damage as the server does: a fifth of the Attack per strike, by grade', () => {
    expect(damageOf(['good', 'good', 'good', 'good', 'good'], 1000, rules)).toBe(1000);
    expect(damageOf(['perfect', 'miss'], 1000, rules)).toBe(400);
    expect(damageOf([], 1000, rules)).toBe(0);
  });

  it('tells the odds from Attack against health', () => {
    expect(oddsOf(2000, 1000, rules)).toBe('sure');
    expect(oddsOf(1000, 1000, rules)).toBe('good');
    expect(oddsOf(800, 1000, rules)).toBe('hard');
    expect(oddsOf(600, 1000, rules)).toBe('no');
  });
});

describe('when the boss is here', () => {
  it('waits for Saturday, stays the weekend, and is done once fought', () => {
    expect(bossStatus(week, SAT - 1)).toBe('waiting');
    expect(bossStatus(week, SAT)).toBe('here');
    expect(bossStatus(week, MON - 1)).toBe('here');
    const fought = (won: boolean) => ({ ...week, fight: { won } as Bosses['fight'] });
    expect(bossStatus(fought(true), SAT + HOUR)).toBe('won');
    expect(bossStatus(fought(false), SAT + HOUR)).toBe('lost');
  });

  it('says when it comes, and how long it stays', () => {
    expect(bossWhen(week, SAT - 5 * 24 * HOUR)).toBe('Comes on Saturday');
    expect(bossWhen(week, SAT - 20 * HOUR)).toBe('Comes tomorrow');
    expect(bossWhen(week, SAT - 5 * HOUR)).toBe('Comes in 5 hours');
    expect(bossWhen(week, SAT - 30 * 60_000)).toBe('Comes in less than an hour');
    expect(bossWhen(week, SAT + HOUR)).toBe('Here until Sunday night');
    expect(bossWhen(week, MON - 5.5 * HOUR)).toBe('Leaves in 5 hours');
    expect(bossWhen(week, MON - 1.5 * HOUR)).toBe('Leaves in 1 hour');
    expect(bossWhen(week, MON - 10 * 60_000)).toBe('Leaves within the hour');
  });

  it('puts its places on the map, glowing with its name only while it’s here', () => {
    const b = { ...week, boss: 'goblin', spots: [spot(1, 21, 52), spot(2, 21.01, 52.01)] } as unknown as Bosses;
    const features = (now: number) => JSON.parse(bossJson(b, now)).features;
    expect(features(SAT + HOUR)).toHaveLength(2);
    expect(features(SAT + HOUR)[0].properties).toEqual({ id: 1, icon: 'boss-goblin', here: true, label: BOSSES.goblin.name });
    expect(features(SAT - HOUR)[0].properties).toMatchObject({ here: false, label: 'Saturday' });
    expect(features(SAT - HOUR)[1].geometry.coordinates).toEqual([21.01, 52.01]);
    expect(JSON.parse(bossJson(null, SAT)).features).toEqual([]);
  });
});

describe('where the boss is', () => {
  it('names its places, or says what kind they are', () => {
    expect(spotName({ kind: 'attraction', name: 'Old Port' })).toBe('Old Port');
    expect(spotName({ kind: 'park', name: null })).toBe('A park');
    expect(spotName({ kind: 'land', name: null })).toBe('A street on your land');
    expect(spotName({ kind: 'viewpoint', name: null })).toBe('A landmark');
  });

  it('measures and writes distances', () => {
    expect(metersBetween([21, 52], [21, 52.001])).toBeCloseTo(111.2, 0);
    expect(metersBetween([21, 52], [21.001, 52])).toBeCloseTo(68.5, 0);
    expect(distanceText(3)).toBe('10 m');
    expect(distanceText(84)).toBe('80 m');
    expect(distanceText(994)).toBe('990 m');
    expect(distanceText(995)).toBe('1.0 km');
    expect(distanceText(2420)).toBe('2.4 km');
  });

  it('lets the player fight within 100 m, forgiving up to 50 m of the phone’s error', () => {
    expect(inReach(100, 0, rules)).toBe(true);
    expect(inReach(101, 0, rules)).toBe(false);
    expect(inReach(140, 40, rules)).toBe(true);
    expect(inReach(151, 400, rules)).toBe(false);
    expect(inReach(90, -1, rules)).toBe(true);
  });

  it('picks the nearest place, or the one by the castle when it can’t tell', () => {
    const spots = [spot(1, 21, 52), spot(2, 21.02, 52), spot(3, 21.04, 52)];
    expect(nearestSpot(spots, [21.035, 52])?.id).toBe(3);
    expect(nearestSpot(spots, null)?.id).toBe(1);
    expect(nearestSpot([], [21, 52])).toBeNull();
  });
});

describe('artifacts', () => {
  it('say what they give', () => {
    expect(artifactGives('rhinoHorn', 0.06)).toBe('+6% Attack against lairs and bosses');
    expect(artifactGives('stormAmulet', 0.3)).toBe('Your army and scouts travel 30% faster');
    expect(Object.keys(ARTIFACTS)).toHaveLength(4);
  });

  it('merge three pieces into the next star, up to three', () => {
    expect(canMerge(horn({ pieces: 2 }), rules)).toBe(false);
    expect(canMerge(horn({ pieces: 3 }), rules)).toBe(true);
    expect(canMerge(horn({ pieces: 3, stars: 3 }), rules)).toBe(false);
    expect(shareMerged(horn({ pieces: 3 }), rules)).toBeCloseTo(0.2);
    expect(shareMerged(horn({ pieces: 4, stars: 1 }), rules)).toBeCloseTo(0.31);
  });

  it('sum up where each stands', () => {
    expect(artifactLine(horn(), rules)).toBe('Not found yet');
    expect(artifactLine(horn({ pieces: 1 }), rules)).toBe('1 of 3 pieces');
    expect(artifactLine(horn({ pieces: 3 }), rules)).toBe('Ready to merge');
    expect(artifactLine(horn({ stars: 1 }), rules)).toBe('0 of 3 pieces');
    expect(artifactLine(horn({ stars: 3, pieces: 5 }), rules)).toBe('Complete');
  });
});
