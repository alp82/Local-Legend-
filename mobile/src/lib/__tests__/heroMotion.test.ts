import { describe, expect, it } from '@jest/globals';

import { type Fix, HERO_MOTION, type HeroMotion, type Move, onFix, onTick, screenRightM, speedOf, STILL } from '../heroMotion';

const LAT = 52.5;
const LNG = 13.4;
const dLat = (m: number) => m / 111_195;
const dLng = (m: number) => m / (111_195 * Math.cos((LAT * Math.PI) / 180));

/** A fix `east` and `north` meters from the origin at `t` seconds. */
function fix(t: number, east: number, north: number, extra: Partial<Fix> = {}): Fix {
  return { t: t * 1000, lng: LNG + dLng(east), lat: LAT + dLat(north), acc: 5, speed: null, ...extra };
}

/** Feeds fixes in order on a north-up map; the last state and every move. */
function run(fixes: Fix[], bearing = 0, start: HeroMotion = STILL) {
  let state = start;
  const moves: Move[] = [];
  for (const f of fixes) {
    const r = onFix(state, f, bearing);
    state = r.state;
    moves.push(r.move);
  }
  return { state, moves };
}

/** Walking east at `mps`, one fix a second, for `seconds`. */
const walkEast = (mps: number, seconds: number, from = 0, extra: Partial<Fix> = {}) =>
  Array.from({ length: seconds + 1 }, (_, i) => fix(from + i, (from + i) * mps, 0, extra));

describe('heroMotion', () => {
  it('jumps to the first fix and stands', () => {
    const { state, moves } = run([fix(0, 0, 0)]);
    expect(moves[0]).toEqual({ to: [LNG, LAT], ms: 0 });
    expect(state.gait).toBe('idle');
  });

  it('ignores inaccurate fixes and fixes out of order', () => {
    const { state, moves } = run([fix(2, 0, 0), fix(3, 30, 0, { acc: 40 }), fix(1, 30, 0), fix(2, 30, 0)]);
    expect(moves.slice(1)).toEqual([null, null, null]);
    expect(state.recent).toHaveLength(1);
  });

  it('places the hero with a rough first fix, and follows rough fixes only when clearly elsewhere', () => {
    const first = run([fix(0, 0, 0, { acc: 60 })]);
    expect(first.moves[0]).toEqual({ to: [LNG, LAT], ms: 0 });
    const near = run([fix(5, 40, 0, { acc: 60, speed: 2 })], 0, first.state);
    expect(near.moves[0]).toBeNull();
    const far = run([fix(10, 80, 0, { acc: 60, speed: 2 })], 0, first.state);
    expect(far.moves[0]?.ms).toBe(HERO_MOTION.maxGlideMs);
    expect(far.state.gait).toBe('idle');
    expect(far.state.recent).toHaveLength(0);
  });

  it('walks after the speed holds for a moment, and glides between fixes', () => {
    const { state, moves } = run(walkEast(1.4, 6, 0, { speed: 1.4 }));
    expect(state.gait).toBe('walk');
    const glide = moves[5]!;
    expect(glide.ms).toBe(1000);
    expect(glide.to[0]).toBeCloseTo(LNG + dLng(5 * 1.4), 9);
  });

  it("doesn't start walking on a single fast fix", () => {
    const { state } = run([fix(0, 0, 0, { speed: 0 }), fix(1, 2, 0, { speed: 1.5 }), fix(2, 2.2, 0, { speed: 0.1 })]);
    expect(state.gait).toBe('idle');
  });

  it('runs at running pace, and drops back to walking with some slack', () => {
    const fast = run(walkEast(3.2, 4, 0, { speed: 3.2 }));
    expect(fast.state.gait).toBe('run');
    const easing = run([fix(5, 16, 0, { speed: 2.4 })], 0, fast.state);
    expect(easing.state.gait).toBe('run');
    const slower = run([fix(6, 18, 0, { speed: 2.0 })], 0, easing.state);
    expect(slower.state.gait).toBe('walk');
  });

  it('stops after the speed stays low, not at the first slow fix', () => {
    const walking = run(walkEast(1.4, 6, 0, { speed: 1.4 })).state;
    const pause = run([fix(7, 9, 0, { speed: 0.1 })], 0, walking).state;
    expect(pause.gait).toBe('walk');
    const stopped = run([fix(8, 9.1, 0, { speed: 0 }), fix(10.5, 9.1, 0, { speed: 0 })], 0, pause).state;
    expect(stopped.gait).toBe('idle');
  });

  it('stands still when the fixes stop coming', () => {
    const walking = run(walkEast(1.4, 6, 0, { speed: 1.4 })).state;
    expect(onTick(walking, 6000 + HERO_MOTION.stillAfterMs - 1).gait).toBe('walk');
    expect(onTick(walking, 6000 + HERO_MOTION.stillAfterMs).gait).toBe('idle');
  });

  it("isn't fooled by drift around a spot", () => {
    // A phone on a table: fixes wander a few meters, no speed from the phone.
    const wander: [number, number][] = [[0, 0], [3, 1], [-1, 2.5], [2, -2], [-2.5, -1], [1, 3], [-3, 0], [2.5, 1.5], [0, -3], [-1, 1]];
    const { state, moves } = run(wander.map(([e, n], i) => fix(i * 1.5, e, n)));
    expect(state.gait).toBe('idle');
    expect(moves.slice(1).every((m) => m === null)).toBe(true);
  });

  it('measures speed over the window when the phone gives none', () => {
    const fixes = walkEast(1.2, 5);
    expect(speedOf(fixes.slice(0, 2))).toBeNull();
    expect(speedOf(fixes)).toBeCloseTo(1.2, 2);
    expect(run(fixes).state.gait).toBe('walk');
  });

  it('faces the way the player walks on screen, and keeps it while standing', () => {
    const east = run(walkEast(1.4, 6, 0, { speed: 1.4 })).state;
    expect(east.facing).toBe(1);
    const west = run(
      Array.from({ length: 4 }, (_, i) => fix(7 + i, 8.4 - (i + 1) * 1.4, 0, { speed: 1.4 })),
      0,
      east,
    ).state;
    expect(west.facing).toBe(-1);
    const stopped = onTick(west, 7000 + 4000 + HERO_MOTION.stillAfterMs);
    expect(stopped.gait).toBe('idle');
    expect(stopped.facing).toBe(-1);
  });

  it('turns with the map: walking east on a map turned to the east goes up the screen', () => {
    const a: [number, number] = [LNG, LAT];
    const b: [number, number] = [LNG + dLng(10), LAT];
    expect(screenRightM(a, b, 0)).toBeCloseTo(10, 1);
    expect(screenRightM(a, b, 90)).toBeCloseTo(0, 1);
    expect(screenRightM(a, b, 180)).toBeCloseTo(-10, 1);
    // Walking north on a map turned to the east goes left.
    expect(screenRightM(a, [LNG, LAT + dLat(10)], 90)).toBeCloseTo(-10, 1);
  });

  it("doesn't turn around on a step straight up the screen", () => {
    const walking = run(walkEast(1.4, 6, 0, { speed: 1.4 })).state;
    const north = run([fix(7, 8.4 + 0.5, 1.4, { speed: 1.4 }), fix(8, 8.4 + 0.2, 2.8, { speed: 1.4 })], 0, walking).state;
    expect(north.facing).toBe(1);
  });

  it('jumps instead of gliding across a long gap', () => {
    const walking = run(walkEast(1.4, 6, 0, { speed: 1.4 })).state;
    const { moves } = run([fix(60, 400, 0, { speed: 1.4 })], 0, walking);
    expect(moves[0]?.ms).toBe(0);
  });

  it('keeps glides between the shortest and longest', () => {
    const walking = run(walkEast(1.4, 6, 0, { speed: 1.4 })).state;
    expect(run([fix(6.1, 9, 0, { speed: 1.4 })], 0, walking).moves[0]?.ms).toBe(HERO_MOTION.minGlideMs);
    expect(run([fix(10, 14, 0, { speed: 1.4 })], 0, walking).moves[0]?.ms).toBe(HERO_MOTION.maxGlideMs);
  });
});
