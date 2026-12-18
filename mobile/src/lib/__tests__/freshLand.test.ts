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
