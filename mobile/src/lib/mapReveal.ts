// The map reveal (docs/map-reveal.md): the first time a new player sees the map, it plays
// their own neighborhood's change in four beats, then hands the map over:
//
//   streets  the plain street map, where they stand
//   paint    the painted land washes in over it
//   mist     the Mist rolls in from every side and swallows it all
//   mines    glowing "?" marks rise over the two mines nearest them: somewhere to walk
//
// This file is the pure part: the timeline, the words, and the shapes the map draws.
// hooks/use-map-reveal.ts plays it; components/map-reveal.tsx shows the words.
import type { FirstMine } from './firstMinesApi';
import type { Site } from './sitesApi';

export type RevealPhase = 'streets' | 'paint' | 'mist' | 'mines';

/** When each beat starts, in ms from the start. The last one waits for the player. */
export const REVEAL_TIMELINE: readonly { phase: RevealPhase; at: number }[] = [
  { phase: 'streets', at: 0 },
  { phase: 'paint', at: 2600 },
  { phase: 'mist', at: 6400 },
  { phase: 'mines', at: 9600 },
];

/** How long the painting takes to wash in over the streets. */
export const PAINT_FADE_MS = 1800;
/** How long the Mist takes to close in, from the first wisp at the edge to the player. */
export const MIST_CLOSE_MS = 2800;
/** How far out the Mist starts, in meters: past the edge of a tilted screen. */
export const MIST_START_M = 1800;

/** The beat at `ms` from the start. */
export function phaseAt(ms: number): RevealPhase {
  let phase: RevealPhase = 'streets';
  for (const step of REVEAL_TIMELINE) if (ms >= step.at) phase = step.phase;
  return phase;
}

export type RevealCaption = { title: string; sub?: string };

export const REVEAL_CAPTIONS: Record<RevealPhase, RevealCaption> = {
  streets: { title: 'This is your neighborhood.' },
  paint: { title: 'Here, it’s a realm.', sub: 'And it could be yours.' },
  mist: { title: 'But the Mist has swallowed it.', sub: 'Every street you walk pushes it back.' },
  mines: { title: 'Something glints in the Mist.', sub: 'Mines! Walk there, and the land and its riches are yours.' },
};

/** The last beat's words while the marks are still being looked for. */
export const LOOKING_CAPTION: RevealCaption = { title: 'Something stirs in the Mist…' };

/** The last beat's words when there's no mine nearby. */
export const NO_MINES_CAPTION: RevealCaption = {
  title: 'Walk, and the Mist gives way.',
  sub: 'Every street you walk becomes yours, and what hides there too.',
};

/** Ease in and out: slow start, slow finish. */
export function easeInOut(k: number): number {
  const t = Math.max(0, Math.min(1, k));
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

/** The clear circle left around the player while the Mist closes, `k` from 0 (start) to 1 (closed). */
export function curtainRadius(k: number): number {
  return MIST_START_M * (1 - easeInOut(k));
}

type Ring = [number, number][];

/** Degrees per meter north, and east at a latitude. */
const M_PER_DEG = 111_320;

const WORLD_RING: Ring = [
  [-180, -85.0511],
  [180, -85.0511],
  [180, 85.0511],
  [-180, 85.0511],
  [-180, -85.0511],
];

const POINTS = 96;

/**
 * A billowing circle around `center`, `radiusM` meters across at its middle. Its edge rolls
 * with `t` (seconds), so a closing Mist churns instead of shrinking as a ring. Clockwise for
 * a hole (`clockwise`), else counterclockwise.
 */
export function cloudRing(center: [number, number], radiusM: number, t: number, clockwise: boolean): Ring {
  const [lng, lat] = center;
  const kLng = 1 / (M_PER_DEG * Math.cos((lat * Math.PI) / 180));
  const ring: Ring = [];
  for (let i = 0; i < POINTS; i++) {
    const a = ((clockwise ? -i : i) / POINTS) * 2 * Math.PI;
    const wobble = 1 + 0.07 * Math.sin(3 * a + 1.1 * t) + 0.045 * Math.sin(5 * a - 1.7 * t) + 0.025 * Math.sin(9 * a + 2.3 * t);
    const r = radiusM * wobble;
    ring.push([lng + r * Math.cos(a) * kLng, lat + (r * Math.sin(a)) / M_PER_DEG]);
  }
  ring.push(ring[0]);
  return ring;
}

/** The leading edge of the closing Mist: bands just past the clear circle, thickest at the front. */
const FRONT = [
  { from: 0, to: 0.18, t: 0.45 },
  { from: 0.18, to: 0.4, t: 0.28 },
  { from: 0.4, to: 0.7, t: 0.12 },
];

export type Curtain = {
  /** The Mist: the whole world but a billowing clear circle around the player. */
  mist: string;
  /** Its front: bands just past the circle, each with `t`, how much it thickens the Mist. */
  front: string;
};

/**
 * The closing Mist, `radiusM` from `center`, as GeoJSON for the map's Mist and the front over
 * it. At radius 0 the Mist is the whole world, as over a player with no land, and has no front.
 */
export function curtain(center: [number, number], radiusM: number, t: number): Curtain {
  const fc = (features: unknown[]) => JSON.stringify({ type: 'FeatureCollection', features });
  if (radiusM < 1) {
    return { mist: fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [WORLD_RING] } }]), front: fc([]) };
  }
  const at = (share: number, clockwise: boolean) => cloudRing(center, radiusM * (1 + share), t, clockwise);
  return {
    mist: fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [WORLD_RING, at(0, true)] } }]),
    front: fc(
      FRONT.map((band) => ({
        type: 'Feature',
        properties: { t: band.t },
        geometry: { type: 'Polygon', coordinates: [at(band.to, false), at(band.from, true)] },
      })),
    ),
  };
}

/** A "?" mark: a mine under the Mist. */
export type Mark = { id: string; lng: number; lat: number };

/**
 * The mines to mark with a "?", once each: a new player's first mines not captured yet, and every
 * mine the map knows of that the Mist still covers. One on the player's land is never marked.
 */
export function hiddenMines(first: readonly FirstMine[], sites: readonly Site[]): Mark[] {
  const mines = sites.filter((s) => s.kind === 'mine');
  const owned = new Set(mines.filter((s) => s.visibility === 'owned').map((s) => s.id));
  const marks = new Map<string, Mark>();
  for (const { id, lng, lat } of [...first.filter((m) => !m.captured), ...mines]) {
    if (!owned.has(id)) marks.set(id, { id, lng, lat });
  }
  return [...marks.values()];
}

/** The "?" marks as GeoJSON points. */
export function mysteryJson(marks: readonly Mark[]): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: marks.map((m) => ({ type: 'Feature', properties: { id: m.id }, geometry: { type: 'Point', coordinates: [m.lng, m.lat] } })),
  });
}

/**
 * The box that holds the player and the marks, [west, south, east, north], grown so nothing
 * sits on its edge. Null with no marks.
 */
export function revealBounds(center: [number, number], mines: readonly FirstMine[]): [number, number, number, number] | null {
  const shown = mines.filter((m) => !m.captured);
  if (shown.length === 0) return null;
  const lngs = [center[0], ...shown.map((m) => m.lng)];
  const lats = [center[1], ...shown.map((m) => m.lat)];
  // at least 150 m around everything
  const padLat = 150 / M_PER_DEG;
  const padLng = padLat / Math.cos((center[1] * Math.PI) / 180);
  return [Math.min(...lngs) - padLng, Math.min(...lats) - padLat, Math.max(...lngs) + padLng, Math.max(...lats) + padLat];
}

/** Meters between two [lng, lat] points (equirectangular; fine at walking distances). */
export function metersBetween(a: [number, number], b: [number, number]): number {
  const kLng = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  return Math.hypot((b[0] - a[0]) * kLng, b[1] - a[1]) * M_PER_DEG;
}

/** "about 450 m" or "about 1.2 km", for how far a mark is. */
export function aboutDistance(m: number): string {
  if (m < 1000) return `about ${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `about ${(m / 1000).toFixed(1)} km`;
}
