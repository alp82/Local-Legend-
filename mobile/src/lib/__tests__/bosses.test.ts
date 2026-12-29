import { describe, expect, it } from '@jest/globals';

import type { Artifact, Bosses } from '../bossApi';
import {
  ARTIFACTS,
  artifactGives,
  artifactLine,
  BOSSES,
  bossJson,
  bossNews,
  bossShown,
  bossStatus,
  bossWhen,
  canMerge,
  damageOf,
  distanceText,
  gradeOf,
  inReach,
  isDown,
  isFurious,
  metersBetween,
  moveOf,
  oddsOf,
  oddsText,
  RING_START,
  ringMs,
  ringPath,
  shareMerged,
  spotName,
  unitsLost,
} from '../bosses';

/** As private.boss_settings has them. */
const rules = {
  strikes: 8,
  grades: { miss: 0, graze: 0.5, good: 1, perfect: 1.5 },
  maxShare: 0.2,
  losses: { miss: 50, graze: 25, good: 10, perfect: 0 },
  radiusM: 100, accuracyM: 50, weakBonus: 0.5, mergePieces: 3,
  maxStars: 3,
};
const HOUR = 3_600_000;
const SAT = Date.parse('2026-12-26T04:00:00Z');
const MON = SAT + 48 * HOUR;
const week = { opensAt: new Date(SAT).toISOString(), closesAt: new Date(MON).toISOString(), fight: null };

const horn = (extra: Partial<Artifact> = {}): Artifact => ({ id: 'rhinoHorn', boss: 'brute', pieces: 0, stars: 0, share: 0, each: 0.03, great: [0.2, 0.28, 0.35], ...extra });

describe('the bosses’ rhythms', () => {
  it('give every boss eight strikes on its picture, each long enough to see coming, from outside and from the middle', () => {
    for (const info of Object.values(BOSSES)) {
      expect(info.moves).toHaveLength(rules.strikes);
      expect(info.perfectMs).toBeLessThan(info.goodMs);
      expect(info.goodMs).toBeLessThan(info.grazeMs);
      expect(new Set(info.moves.map((m) => m.from ?? 'out'))).toEqual(new Set(['out', 'in', 'both']));
      for (const m of info.moves) {
        expect(m.x).toBeGreaterThan(0.15);
        expect(m.x).toBeLessThan(0.85);
        expect(m.y).toBeGreaterThan(0.15);
        expect(m.y).toBeLessThan(0.85);
        expect(m.ms).toBeGreaterThanOrEqual(800);
      }
    }
  });

  it('bring every ring onto its target exactly when a perfect strike is due, from either side', () => {
    for (const info of Object.values(BOSSES)) {
      for (const [move, from] of info.moves.flatMap((m) => [[m, 'out'], [m, 'in']] as const)) {
        const { inputRange, outputRange } = ringPath(info, move, from);
        expect(inputRange[0]).toBe(0);
        expect(inputRange[inputRange.length - 1]).toBe(1);
        inputRange.slice(1).forEach((t, i) => expect(t).toBeGreaterThan(inputRange[i]));
        expect(outputRange[0]).toBe(RING_START[from]);
        // At the moment it's due, the ring is the target's size.
        const due = inputRange.indexOf(move.ms / ringMs(info, move));
        expect(due).toBe(inputRange.length - 2);
        expect(outputRange[due]).toBeCloseTo(1);
        // Afterwards it goes on the same way a little, until a strike can't land anymore.
        const past = outputRange[outputRange.length - 1]!;
        if (from === 'out') expect(past).toBeLessThan(1);
        else expect(past).toBeGreaterThan(1);
        expect(past).toBeGreaterThan(0.35);
        expect(past).toBeLessThan(1.4);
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
    expect(gradeOf(info, move, move.ms + info.goodMs + 1)).toBe('graze');
    expect(gradeOf(info, move, move.ms - info.grazeMs)).toBe('graze');
    expect(gradeOf(info, move, move.ms - info.grazeMs - 1)).toBe('miss');
    expect(gradeOf(info, move, 200)).toBe('miss');
  });

  it('let a ring stay exactly as long as a strike can still land', () => {
    const info = BOSSES.elder;
    const move = info.moves[1];
    expect(ringMs(info, move)).toBe(move.ms + info.grazeMs);
    expect(gradeOf(info, move, ringMs(info, move))).toBe('graze');
  });

  it('get faster once the boss is furious, below half its health', () => {
    expect(isFurious(499, 1000)).toBe(false);
    expect(isFurious(500, 1000)).toBe(true);
    for (const info of Object.values(BOSSES)) {
      info.moves.forEach((m, i) => {
        expect(moveOf(info, i, false)).toBe(m);
        const fast = moveOf(info, i, true);
        expect(fast).toEqual({ ...m, ms: fast.ms });
        expect(fast.ms).toBeLessThan(m.ms);
        expect(fast.ms).toBeGreaterThanOrEqual(680);
      });
    }
  });
});

describe('the fight', () => {
  it('counts damage as the server does: an eighth of the Attack per strike, by grade', () => {
    expect(damageOf(Array(8).fill('good'), 800, 2000, rules)).toBe(800);
    expect(damageOf(['perfect', 'miss', 'graze'], 800, 2000, rules)).toBe(200);
    expect(damageOf([], 800, 2000, rules)).toBe(0);
  });

  it('takes five strikes at least, however strong the army', () => {
    const after = (n: number) => isDown(damageOf(Array(n).fill('perfect'), 1e6, 333, rules), 333);
    expect(after(4)).toBe(false);
    expect(after(5)).toBe(true);
  });

  it('costs units by how far off each strike was, as the server counts them', () => {
    // The same fight as in supabase/tests/bosses_test.sql.
    expect(unitsLost(['perfect', 'perfect', 'graze', 'miss', 'perfect', 'perfect', 'good'], 100, rules)).toBe(9);
    expect(unitsLost(['perfect', 'perfect', 'perfect', 'perfect', 'miss', 'miss', 'miss', 'miss'], 1000, rules)).toBe(200);
    expect(unitsLost(Array(8).fill('perfect'), 1000, rules)).toBe(0);
    expect(unitsLost(Array(8).fill('miss'), 0, rules)).toBe(0);
    expect(unitsLost(['good'], 40, rules)).toBe(0);
  });

  it('tells the odds from Attack against health, and how many perfect strikes it takes', () => {
    expect(oddsOf(2000, 1000, rules)).toEqual({ odds: 'easy', perfects: 0 });
    expect(oddsOf(1000, 1000, rules)).toEqual({ odds: 'good', perfects: 0 });
    // 8 strikes have to add up to 10: four perfect ones and four good ones.
    expect(oddsOf(800, 1000, rules)).toEqual({ odds: 'hard', perfects: 4 });
    expect(isDown(damageOf(['perfect', 'perfect', 'perfect', 'perfect', 'good', 'good', 'good', 'good'], 800, 1000, rules), 1000)).toBe(true);
    expect(isDown(damageOf(['perfect', 'perfect', 'perfect', 'good', 'good', 'good', 'good', 'good'], 800, 1000, rules), 1000)).toBe(false);
    expect(oddsOf(600, 1000, rules).odds).toBe('no');
    expect(oddsText({ odds: 'hard', perfects: 4 })).toBe('You’ll need 4 perfect strikes or more.');
    expect(oddsText({ odds: 'hard', perfects: 1 })).toBe('You’ll need 1 perfect strike or more.');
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

  it('shows itself on Thursday, and not before', () => {
    const THU = SAT - 48 * HOUR;
    expect(new Date(THU).getUTCDay()).toBe(4);
    expect(bossShown(week, THU - 1)).toBe(false);
    expect(bossShown(week, THU)).toBe(true);
    expect(bossShown(week, SAT)).toBe(true);
    // The card that says who's coming is for Thursday only; the one that it's here, for the weekend.
    expect(bossNews(week, THU - 1)).toBeNull();
    expect(bossNews(week, THU)).toBe('coming');
    expect(bossNews(week, THU + 24 * HOUR)).toBeNull();
    expect(bossNews(week, SAT)).toBe('here');
    expect(bossNews(week, MON)).toBeNull();
    expect(bossNews({ ...week, fight: { won: true } as Bosses['fight'] }, SAT + HOUR)).toBeNull();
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

  it('puts it on the map at its place, glowing with its name only while it’s here', () => {
    const b = { ...week, boss: 'goblin', spot: { id: 1, kind: 'park', name: null, lng: 21, lat: 52, distanceM: 0 } } as unknown as Bosses;
    const features = (now: number) => JSON.parse(bossJson(b, now)).features;
    expect(features(SAT + HOUR)).toHaveLength(1);
    expect(features(SAT + HOUR)[0].properties).toEqual({ icon: 'boss-goblin', here: true, label: BOSSES.goblin.name });
    expect(features(SAT - HOUR)[0].properties).toMatchObject({ here: false, label: 'Saturday' });
    expect(features(SAT - 49 * HOUR)).toEqual([]);
    expect(features(SAT - HOUR)[0].geometry.coordinates).toEqual([21, 52]);
    expect(JSON.parse(bossJson({ ...b, spot: null }, SAT)).features).toEqual([]);
    expect(JSON.parse(bossJson(null, SAT)).features).toEqual([]);
  });
});

describe('where the boss is', () => {
  it('names its place, or says what kind it is', () => {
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
