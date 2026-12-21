import { describe, expect, it } from '@jest/globals';

import type { FirstMine } from '../firstMinesApi';
import type { Site } from '../sitesApi';
import {
  aboutDistance,
  cloudRing,
  curtain,
  curtainRadius,
  hiddenMines,
  metersBetween,
  MIST_START_M,
  mysteryJson,
  phaseAt,
  REVEAL_CAPTIONS,
  REVEAL_TIMELINE,
  revealBounds,
} from '../mapReveal';

const HOME: [number, number] = [19.935, 50.057];

/** Twice the ring's signed area in degrees²: above 0 counterclockwise (y up). */
function signedArea(ring: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return a;
}

type Polygon = { geometry: { coordinates: [number, number][][] } };

const mine = (id: string, n: number, e: number, captured = false): FirstMine => ({
  id,
  lng: HOME[0] + e / (111_320 * Math.cos((HOME[1] * Math.PI) / 180)),
  lat: HOME[1] + n / 111_320,
  captured,
});

describe('the map reveal', () => {
  it('plays streets, paint, Mist, then the mines, in that order', () => {
    expect(REVEAL_TIMELINE.map((s) => s.phase)).toEqual(['streets', 'paint', 'mist', 'mines']);
    expect(phaseAt(0)).toBe('streets');
    expect(phaseAt(REVEAL_TIMELINE[1].at - 1)).toBe('streets');
    expect(phaseAt(REVEAL_TIMELINE[1].at)).toBe('paint');
    expect(phaseAt(REVEAL_TIMELINE[2].at + 10)).toBe('mist');
    expect(phaseAt(10 * 60_000)).toBe('mines');
    for (const s of REVEAL_TIMELINE) expect(REVEAL_CAPTIONS[s.phase].title.length).toBeGreaterThan(0);
  });

  it('closes the Mist from past the screen to the player, slow at both ends', () => {
    expect(curtainRadius(0)).toBe(MIST_START_M);
    expect(curtainRadius(1)).toBe(0);
    expect(curtainRadius(2)).toBe(0);
    const steps = [0, 0.1, 0.5, 0.9, 1].map(curtainRadius);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeLessThan(steps[i - 1]);
    // slow start: the first tenth moves it less than a tenth of the way
    expect(MIST_START_M - curtainRadius(0.1)).toBeLessThan(MIST_START_M / 10);
  });

  it('leaves a billowing clear circle, a hole in the world turned the other way', () => {
    const { mist, front } = curtain(HOME, 500, 1.3);
    const [shape] = JSON.parse(mist).features as Polygon[];
    const [world, hole] = shape.geometry.coordinates;
    expect(hole[0]).toEqual(hole[hole.length - 1]);
    expect(Math.sign(signedArea(world))).toBe(1);
    expect(Math.sign(signedArea(hole))).toBe(-1);
    for (const p of hole) {
      const d = metersBetween(HOME, p);
      expect(d).toBeGreaterThan(500 * 0.84);
      expect(d).toBeLessThan(500 * 1.16);
    }
    // its front: bands just past the circle, thickest nearest it
    const bands = JSON.parse(front).features as (Polygon & { properties: { t: number } })[];
    expect(bands.length).toBe(3);
    expect(bands.map((b) => b.properties.t)).toEqual([...bands.map((b) => b.properties.t)].sort((a, b) => b - a));
    for (const b of bands) {
      expect(Math.sign(signedArea(b.geometry.coordinates[0]))).toBe(1);
      expect(Math.sign(signedArea(b.geometry.coordinates[1]))).toBe(-1);
    }
  });

  it('covers the whole world once closed, as over a player with no land, with no front', () => {
    const { mist, front } = curtain(HOME, 0, 3);
    const [shape] = JSON.parse(mist).features as Polygon[];
    expect(shape.geometry.coordinates.length).toBe(1);
    expect(JSON.parse(front).features).toEqual([]);
  });

  it('churns: the edge moves with time', () => {
    expect(cloudRing(HOME, 400, 0, true)).not.toEqual(cloudRing(HOME, 400, 1, true));
  });
});

describe('the "?" marks', () => {
  const near = mine('mine:a', 0, 300);
  const far = mine('mine:b', 800, -200);
  const taken = mine('mine:c', -100, 0, true);

  it('show the first mines not captured yet', () => {
    const { features } = JSON.parse(mysteryJson(hiddenMines([near, far, taken], [])));
    expect(features.map((f: { properties: { id: string } }) => f.properties.id)).toEqual(['mine:a', 'mine:b']);
    expect(hiddenMines([taken], [])).toEqual([]);
  });

  it('show every mine still under the Mist once, and none on the player’s land', () => {
    const site = (id: string, visibility: Site['visibility'], kind: Site['kind'] = 'mine'): Site => ({
      id,
      kind,
      subtype: kind === 'mine' ? 'quarry' : 'cafe',
      name: null,
      lng: HOME[0],
      lat: HOME[1],
      visibility,
    });
    const marks = hiddenMines([near, far], [site('mine:a', 'silhouette'), site('mine:b', 'owned'), site('mine:d', 'silhouette'), site('mine:e', 'owned'), site('osm:1', 'silhouette', 'place')]);
    expect(marks.map((m) => m.id)).toEqual(['mine:a', 'mine:d']);
    // only where it is: its kind stays a secret
    expect(Object.keys(marks[0]).sort()).toEqual(['id', 'lat', 'lng']);
  });

  it('are framed with the player, with room around them', () => {
    const box = revealBounds(HOME, [near, far, taken]);
    expect(box).not.toBeNull();
    const [w, s, e, n] = box!;
    for (const [lng, lat] of [HOME, [near.lng, near.lat], [far.lng, far.lat]]) {
      expect(lng).toBeGreaterThan(w);
      expect(lng).toBeLessThan(e);
      expect(lat).toBeGreaterThan(s);
      expect(lat).toBeLessThan(n);
    }
    // 150 m past the northmost mark
    expect(metersBetween([far.lng, far.lat], [far.lng, n])).toBeCloseTo(150, 0);
    expect(revealBounds(HOME, [])).toBeNull();
    expect(revealBounds(HOME, [taken])).toBeNull();
  });

  it('say roughly how far', () => {
    expect(metersBetween(HOME, [HOME[0], HOME[1] + 0.001])).toBeCloseTo(111.3, 0);
    expect(aboutDistance(449)).toBe('about 450 m');
    expect(aboutDistance(3)).toBe('about 10 m');
    expect(aboutDistance(1234)).toBe('about 1.2 km');
  });
});
