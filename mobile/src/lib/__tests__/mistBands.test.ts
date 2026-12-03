import { describe, expect, it } from '@jest/globals';

import type { Position } from '../geo';
import { buildMistBands, MIST_REACH_M, mistOpacity, mistThickness } from '../mistBands';
import type { TerritoryGeoJSON } from '../territoryApi';

const LAT = 52.5;
const LNG = 13.4;
const dLat = (m: number) => m / 110_574;
const dLng = (m: number) => m / (111_320 * Math.cos((LAT * Math.PI) / 180));
/** A point `east` and `north` meters from the origin. */
const at = (east: number, north: number): Position => [LNG + dLng(east), LAT + dLat(north)];
/** A square from (x, y) meters, `size` meters wide. */
const square = (x: number, y: number, size: number): Position[] => [at(x, y), at(x + size, y), at(x + size, y + size), at(x, y + size), at(x, y)];

function fc(...polygons: Position[][][]): TerritoryGeoJSON {
  return {
    type: 'FeatureCollection',
    features: polygons.map((coordinates) => ({ type: 'Feature', properties: null, geometry: { type: 'Polygon', coordinates } })),
  };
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

/** The thickness the bands add at a point (0 where no band covers it), checking no two overlap. */
function thicknessAt(bands: GeoJSON.FeatureCollection, p: Position): number {
  const hits = bands.features.filter((f) =>
    (f.geometry as GeoJSON.MultiPolygon).coordinates.some(
      (poly) => inRing(p, poly[0] as Position[]) && !poly.slice(1).some((h) => inRing(p, h as Position[])),
    ),
  );
  expect(hits.length).toBeLessThanOrEqual(1);
  return hits.length ? (hits[0].properties!.t as number) : 0;
}

describe('mistThickness', () => {
  it('is see-through at the border and solid at the reach, thickening faster further out', () => {
    expect(mistThickness(0)).toBe(0);
    expect(mistThickness(MIST_REACH_M)).toBe(1);
    expect(mistThickness(1000)).toBe(1);
    expect(mistThickness(-5)).toBe(0);
    const a = mistThickness(50) - mistThickness(0);
    const b = mistThickness(200) - mistThickness(150);
    expect(b).toBeGreaterThan(a);
  });

  it('gives 60% at the border and 100% from 200 m over a 60% base', () => {
    expect(mistOpacity(0, 0.6)).toBeCloseTo(0.6);
    expect(mistOpacity(100, 0.6)).toBeGreaterThan(0.6);
    expect(mistOpacity(100, 0.6)).toBeLessThan(0.8);
    expect(mistOpacity(200, 0.6)).toBe(1);
  });
});

describe('buildMistBands', () => {
  it('covers the whole world in solid Mist with no claimed land', () => {
    const bands = buildMistBands(null);
    expect(bands.features).toHaveLength(1);
    expect(bands.features[0].properties!.t).toBe(1);
    expect(thicknessAt(bands, at(0, 0))).toBe(1);
  });

  it('thickens with distance from a claimed square', () => {
    const bands = buildMistBands(fc([square(0, 0, 100)]));
    expect(thicknessAt(bands, at(50, 50))).toBe(0); // claimed
    expect(thicknessAt(bands, at(110, 50))).toBe(0); // 10 m out: only the thin base Mist
    expect(thicknessAt(bands, at(150, 50))).toBeCloseTo(mistThickness(50), 2); // the 40–60 m band
    expect(thicknessAt(bands, at(50, -130))).toBeCloseTo(mistThickness(130), 2); // south, 120–140 m
    expect(thicknessAt(bands, at(290, 50))).toBeCloseTo(mistThickness(190), 2); // 180–200 m
    expect(thicknessAt(bands, at(310, 50))).toBe(1); // past the reach: solid
    expect(thicknessAt(bands, at(5000, 5000))).toBe(1);
    // Around a corner the distance is diagonal: 120 m east and north of it is ~170 m.
    expect(thicknessAt(bands, at(220, 220))).toBeCloseTo(mistThickness(170), 2);
    const ts = bands.features.map((f) => f.properties!.t as number);
    expect(ts).toEqual([...ts].sort((a, b) => a - b));
  });

  it('keeps unclaimed land inside a realm thin near its shores and solid in the middle', () => {
    // A 1.2 km square with an 800 m unclaimed hole in the middle.
    const bands = buildMistBands(fc([square(0, 0, 1200), [...square(200, 200, 800)].reverse()]));
    expect(thicknessAt(bands, at(100, 600))).toBe(0); // claimed
    expect(thicknessAt(bands, at(230, 600))).toBeCloseTo(mistThickness(30), 2); // 30 m into the hole
    expect(thicknessAt(bands, at(600, 600))).toBe(1); // 400 m from any shore
    expect(thicknessAt(bands, at(1310, 600))).toBeCloseTo(mistThickness(110), 2); // outside, 110 m east
  });

  it('handles realms far apart, and merges the Mist between close ones', () => {
    const bands = buildMistBands(fc([square(0, 0, 60)], [square(20_000, 0, 60)], [square(220, 0, 60)]));
    expect(thicknessAt(bands, at(20_090, 30))).toBeCloseTo(mistThickness(30), 2);
    expect(thicknessAt(bands, at(-30, 30))).toBeCloseTo(mistThickness(30), 2);
    // Between the squares 160 m apart, the Mist is never solid: 70 m from the first is band 60–80.
    expect(thicknessAt(bands, at(130, 30))).toBeCloseTo(mistThickness(70), 2);
    expect(thicknessAt(bands, at(10_000, 0))).toBe(1);
  });
});
