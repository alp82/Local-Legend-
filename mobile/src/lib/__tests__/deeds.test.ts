import { describe, expect, it } from '@jest/globals';

import { deedCounts, deedView, deedViews, progressText, rewardText, totalText, twinkleAt } from '../deeds';
import { rules } from '../rules.generated';

const longRoad = rules.deeds.list.find((d) => d.id === 'longRoad')!;
const [bronze, silver, gold] = longRoad.tiers;

describe('the deeds in the rules', () => {
  it('each have bronze, silver and gold, with rising targets, and pay something', () => {
    expect(rules.deeds.list.length).toBeGreaterThan(0);
    for (const d of rules.deeds.list) {
      expect(d.tiers.map((t) => t.tier)).toEqual(['bronze', 'silver', 'gold']);
      expect(d.tiers[0].target).toBeLessThan(d.tiers[1].target);
      expect(d.tiers[1].target).toBeLessThan(d.tiers[2].target);
      for (const t of d.tiers) expect(t.xp + Object.values(t.reward).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    }
  });

  it('have unique ids', () => {
    const ids = rules.deeds.list.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('deedView', () => {
  it('works toward bronze before anything is reached', () => {
    const v = deedView(longRoad, { id: 'longRoad', progress: 10, claimed: [], ready: [] });
    expect(v.medal).toBeNull();
    expect(v.claimable).toBeNull();
    expect(v.next).toBe(bronze);
    expect(v.fraction).toBeCloseTo(10 / bronze.target);
    expect(v.tiers.map((t) => t.status)).toEqual(['ahead', 'ahead', 'ahead']);
  });

  it('offers the lowest tier ready, and works toward the next', () => {
    const v = deedView(longRoad, { id: 'longRoad', progress: silver.target + 1, claimed: [], ready: ['bronze', 'silver'] });
    expect(v.claimable).toBe(bronze);
    expect(v.next).toBe(gold);
    expect(v.tiers.map((t) => t.status)).toEqual(['ready', 'ready', 'ahead']);
  });

  it('wears the best tier claimed', () => {
    const v = deedView(longRoad, { id: 'longRoad', progress: silver.target, claimed: ['bronze', 'silver'], ready: [] });
    expect(v.medal).toBe('silver');
    expect(v.claimable).toBeNull();
    expect(v.complete).toBe(false);
  });

  it('is complete once all three are claimed', () => {
    const v = deedView(longRoad, { id: 'longRoad', progress: gold.target + 5, claimed: ['bronze', 'silver', 'gold'], ready: [] });
    expect(v).toMatchObject({ medal: 'gold', claimable: null, next: null, fraction: 1, complete: true });
  });

  it('follows the rules when the server listed nothing for a deed', () => {
    expect(deedView(longRoad).tiers.map((t) => t.status)).toEqual(['ahead', 'ahead', 'ahead']);
    expect(deedViews([]).map((v) => v.deed.id)).toEqual(rules.deeds.list.map((d) => d.id));
  });
});

describe('deedCounts', () => {
  it('counts tiers ready and claimed across every deed', () => {
    const counts = deedCounts([
      { id: 'longRoad', progress: 200, claimed: ['bronze'], ready: ['silver'] },
      { id: 'steadfast', progress: 3, claimed: [], ready: ['bronze'] },
    ]);
    expect(counts).toEqual({ ready: 2, claimed: 1, total: rules.deeds.list.length * 3 });
  });
});

describe('texts', () => {
  it('shows progress in the measure\'s unit, km rounded down', () => {
    expect(progressText('kmWalked', 24.96, 25)).toBe('24.9 / 25 km');
    expect(progressText('daysInARow', 3, 7)).toBe('3 / 7 days');
    expect(progressText('strongholdsCleared', 0, 1)).toBe('0 / 1 stronghold');
    expect(progressText('keepLevel', 3, 6)).toBe('Keep Lv 3 / 6');
    expect(progressText('unitsRecruited', 1234, 2000)).toBe('1,234 / 2,000 units');
  });

  it('shows the total once every tier is reached', () => {
    expect(totalText('kmWalked', 812.47)).toBe('812.4 km');
    expect(totalText('surgesHeld', 1)).toBe('1 surge');
    expect(totalText('keepLevel', 10)).toBe('Keep Lv 10');
  });

  it('says what a tier pays', () => {
    expect(rewardText({ xp: 150, reward: { gold: 0, wood: 20, stone: 20, crystal: 0, gems: 0 } })).toBe('+150 XP · 20 wood · 20 stone');
    expect(rewardText({ xp: 0, reward: { gold: 0, wood: 0, stone: 0, crystal: 0, gems: 2 } })).toBe('2 gems');
  });
});

describe('a sparkle on the Deed earned card', () => {
  it('is brightest at its phase and dimmest half a loop later, with stops in order', () => {
    for (const phase of [0, 0.15, 0.5, 0.7, 0.999]) {
      const { input, out } = twinkleAt(phase);
      expect(input[0]).toBe(0);
      expect(input[input.length - 1]).toBe(1);
      for (let i = 1; i < input.length; i++) expect(input[i]).toBeGreaterThan(input[i - 1]);
      expect(out[input.indexOf(phase)]).toBeCloseTo(1);
      expect(Math.min(...out)).toBeCloseTo(0.15);
      // The loop joins up: the same brightness at its start and its end.
      expect(out[0]).toBeCloseTo(out[out.length - 1]);
    }
  });
});
