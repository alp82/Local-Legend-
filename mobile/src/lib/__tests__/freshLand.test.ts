import { describe, expect, it } from '@jest/globals';

import { freshCells, segmentKinds, walkStripM } from '../freshLand';
import { cellId, cellXY } from '../geo';
import type { LocationPoint } from '../territoryApi';

const LAT = 45.48;
const LNG = -73.58;
const M_LNG = 111_320 * Math.cos((LAT * Math.PI) / 180);

/** A fix `east` meters along the street, `s` seconds into the walk. */
const at = (s: number, east: number, acc: number | null = 5): LocationPoint => ({ t: 1_000_000 + s * 1000, lat: LAT, lng: LNG + east / M_LNG, acc, spd: null });
/** Walking (or driving) east from `from` to `to` meters, a fix every 10 m. */
function move(startS: number, from: number, to: number, mps: number): LocationPoint[] {
  const out: LocationPoint[] = [];
  for (let m = from; m <= to; m += 10) out.push(at(startS + (m - from) / mps, m));
  return out;
}
/** 5 minutes' walk east at 1.4 m/s. From 100 s to 120 s a reflection puts the phone 60 m to the north. */
function canyonWalk(spd: number | null = 1.4, acc = 10): LocationPoint[] {
  const out: LocationPoint[] = [];
  for (let s = 0; s <= 300; s += 5) {
    const off = s >= 100 && s <= 120;
    out.push({ ...at(s, s * 1.4, acc), lat: LAT + (off ? 60 : 0) / 110_574, spd });
  }
  return out;
}
/** 12 seconds' drive at 9 m/s, then half a minute at a red light, again and again. */
function stopAndGo(): LocationPoint[] {
  const out: LocationPoint[] = [];
  for (let block = 0; block < 6; block++) {
    for (let s = 0; s <= 40; s += 4) out.push({ ...at(block * 42 + s, block * 108 + Math.min(s, 12) * 9), spd: s > 0 && s <= 12 ? 9 : 0 });
  }
  return out;
}
const cellAt = (east: number, north = 0) => {
  const c = cellXY(LNG + east / M_LNG, LAT + north / 110_574);
  return cellId(c.x, c.y);
};
const open = (points: LocationPoint[], settledUntil = -Infinity) => freshCells([{ points, settledUntil }], 30);

describe('segmentKinds', () => {
  it('tells walking, driving and gaps apart', () => {
    expect(segmentKinds(move(0, 0, 50, 1.4))).toEqual([null, 'walk', 'walk', 'walk', 'walk', 'walk']);
    expect(segmentKinds(move(0, 0, 200, 12)).slice(3).every((k) => k === 'fast')).toBe(true);
    expect(segmentKinds([at(0, 0), at(121, 10)])).toEqual([null, 'gap']);
    expect(segmentKinds([at(0, 0), at(60, 300)])).toEqual([null, 'gap']);
  });

  it('forgives a short GPS jump on a walk', () => {
    const jump = [...move(0, 0, 100, 1.4), at(73, 112, 10)];
    expect(segmentKinds(jump).at(-1)).toBe('walk');
  });

  it('tells a jump between tall buildings from a vehicle', () => {
    const kinds = segmentKinds(canyonWalk());
    expect(kinds).toContain('jump');
    expect(kinds).not.toContain('fast');
    // Without the phone's own speed, the accuracy it reports has to explain the hop.
    expect(segmentKinds(canyonWalk(null, 20))).not.toContain('fast');
    expect(segmentKinds(canyonWalk(null, 5))).toContain('fast');
    expect(segmentKinds(canyonWalk(0, 5))).toContain('fast');
  });

  it('still knows a car that stops at every light', () => {
    expect(segmentKinds(stopAndGo())).toContain('fast');
    expect(segmentKinds(stopAndGo())).not.toContain('jump');
  });
});

describe('freshCells', () => {
  it('opens the Mist at the first fix, and along the walk to its very end', () => {
    expect(open([at(0, 0)]).has(cellAt(0))).toBe(true);
    const cells = open(move(0, 0, 200, 1.4));
    for (const m of [0, 100, 200]) expect(cells.has(cellAt(m))).toBe(true);
    expect(cells.has(cellAt(100, 20))).toBe(true);
    expect(cells.has(cellAt(100, 60))).toBe(false);
    expect(cells.has(cellAt(260))).toBe(false);
  });

  it('leaves out what the server has decided', () => {
    const walk = move(0, 0, 400, 2);
    const cells = open(walk, walk[20].t);
    expect(cells.has(cellAt(100))).toBe(false);
    expect(cells.has(cellAt(300))).toBe(true);
  });

  it('opens nothing from a car, nor within 2 minutes of one', () => {
    expect(open(move(0, 0, 2000, 12)).size).toBe(0);
    // 5 minutes on foot, then a drive: the last 2 minutes of the walk don't count.
    const walk = move(0, 0, 400, 1.33);
    const cells = open([...walk, ...move(310, 500, 1500, 12)]);
    expect(cells.has(cellAt(50))).toBe(true);
    expect(cells.has(cellAt(380))).toBe(false);
    expect(cells.has(cellAt(1000))).toBe(false);
  });

  it('keeps the walk around a GPS jump, and never closes it again', () => {
    const walk = canyonWalk();
    const cells = open(walk);
    for (const m of [0, 100, 130, 180, 300, 420]) expect(cells.has(cellAt(m))).toBe(true);
    // Drawn with each new fix, as the map does.
    let before = new Set<number>();
    for (let n = 1; n <= walk.length; n++) {
      const now = open(walk.slice(0, n));
      const closed = [...before].filter((c) => !now.has(c) && !cells.has(c)).length;
      // Only the fix that jumped itself, a lone spot off the path, may close.
      expect([...before].filter((c) => !now.has(c)).length).toBe(closed);
      before = now;
    }
    expect(open(stopAndGo()).size).toBe(0);
  });

  it('ignores fixes too inaccurate for the server', () => {
    expect(open([at(0, 0, 60)]).size).toBe(0);
    expect(open([at(0, 0, null)]).size).toBe(0);
  });
});

describe('walkStripM', () => {
  it('widens with the Wayfinder and the Cartographers’ Guild, like the server', () => {
    expect(walkStripM(null, 0)).toBe(30);
    expect(walkStripM('wayfinder', 0)).toBe(35);
    expect(walkStripM('rider', 2)).toBe(40);
    expect(walkStripM('wayfinder', 5)).toBe(60);
  });
});
