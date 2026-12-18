import { describe, expect, it } from '@jest/globals';

import { cellId, CELL_ZOOM, lngLatToTileXY, polygonsOf, signedArea, tileXYToLngLat, type Position } from '../geo';
import { addLand, type GridLand, landOf, landOfCells, NO_LAND, polygonsOfLand, withoutLand } from '../gridLand';

const X0 = 1_234_000;
const Y0 = 700_000;

/** Land from a picture: '#' is land. */
function land(...rows: string[]): GridLand {
  const cells: number[] = [];
  rows.forEach((row, y) => [...row].forEach((c, x) => c === '#' && cells.push(cellId(X0 + x, Y0 + y))));
  return landOfCells(cells);
}

/** Back to cells, as "x,y" from the picture's corner. */
function cellsOf(l: GridLand): string[] {
  const out: string[] = [];
  for (const [y, row] of l) for (let i = 0; i < row.length; i += 2) for (let x = row[i]; x < row[i + 1]; x++) out.push(`${x - X0},${y - Y0}`);
  return out.sort();
}

function inRing([x, y]: Position, ring: Position[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

describe('grid land', () => {
  it('adds and takes away land', () => {
    const a = land('##.', '##.');
    const b = land('.##', '...', '#..');
    expect(cellsOf(addLand(a, b))).toEqual(cellsOf(land('###', '##.', '#..')));
    expect(cellsOf(withoutLand(b, a))).toEqual(cellsOf(land('..#', '...', '#..')));
    expect(withoutLand(a, a).size).toBe(0);
    expect(cellsOf(addLand(NO_LAND, a))).toEqual(cellsOf(a));
  });

  it('traces a block as one ring with only its corners, counterclockwise', () => {
    const polygons = polygonsOf(polygonsOfLand(land('###', '###')));
    expect(polygons).toHaveLength(1);
    expect(polygons[0]).toHaveLength(1);
    expect(polygons[0][0]).toHaveLength(5);
    expect(signedArea(polygons[0][0])).toBeGreaterThan(0);
  });

  it('keeps holes with the land around them, and land inside a hole apart', () => {
    const polygons = polygonsOf(polygonsOfLand(land('#####', '#...#', '#.#.#', '#...#', '#####')));
    expect(polygons.map((p) => p.length).sort()).toEqual([1, 2]);
    const ring = polygons.find((p) => p.length === 2)!;
    expect(signedArea(ring[1])).toBeLessThan(0);
  });

  it('traces land that meets only at a corner as two pieces', () => {
    expect(polygonsOf(polygonsOfLand(land('#.', '.#')))).toHaveLength(2);
  });

  it('gets back the same land from its polygons, rounded like the server’s', () => {
    // Every picture of random land: traced, rounded to 6 decimals, and read again.
    let seed = 7;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let n = 0; n < 60; n++) {
      const rows = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => (random() < 0.35 + (n % 4) * 0.1 ? '#' : '.')).join(''));
      const want = land(...rows);
      const traced = polygonsOfLand(want);
      const rounded = JSON.parse(JSON.stringify(traced, (_, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)));
      expect(cellsOf(landOf(rounded)!)).toEqual(cellsOf(want));
      // And each polygon holds exactly the land it should.
      const polygons = polygonsOf(traced);
      rows.forEach((row, y) =>
        [...row].forEach((c, x) => {
          const at = tileXYToLngLat(X0 + x + 0.5, Y0 + y + 0.5, CELL_ZOOM);
          const hits = polygons.filter((p) => inRing(at, p[0]) && !p.slice(1).some((h) => inRing(at, h)));
          expect(hits).toHaveLength(c === '#' ? 1 : 0);
        }),
      );
    }
  });

  it('refuses land whose border leaves the grid', () => {
    const [w, n] = tileXYToLngLat(X0, Y0, CELL_ZOOM);
    const [e, s] = tileXYToLngLat(X0 + 2, Y0 + 2, CELL_ZOOM);
    const claimed = (ring: Position[]) => ({
      type: 'FeatureCollection' as const,
      features: [{ type: 'Feature' as const, properties: null, geometry: { type: 'Polygon' as const, coordinates: [ring] } }],
    });
    expect(landOf(claimed([[w, n], [w, s], [e, s], [w, n]]))).toBeNull();
    expect(landOf(claimed([[w, n], [w, s], [e, s], [e, n], [w, n]]))!.size).toBe(2);
    expect(lngLatToTileXY(w, n, CELL_ZOOM).x).toBeCloseTo(X0, 5);
  });
});
