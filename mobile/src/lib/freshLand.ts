// The land a walk has just cleared, worked out on the phone so the Mist opens as the player walks
// (docs/mist.md, "Clearing it as you walk"). The server claims a stretch only once the next 2
// minutes of the walk are known, in case the player was getting into a car, and it hears from the
// phone every 30 seconds at best; until then, this is what the map shows.
//
// It is the server's own rule (private.classified_points, claim_walk and cells_near in
// supabase/migrations), so the server nearly always ends up claiming the same cells. It only
// draws: land, resources, chests and mines still come from the server, and once the server has
// decided about a stretch, the map shows the server's answer.
import { CELL_ZOOM, cellId, cellSizeM, distanceM, lngLatToTileXY } from './geo';
import type { HeroId } from './heroes';
import { rules } from './rules.generated';
import type { LocationPoint } from './territoryApi';

/** private.claim_rules() and private.jump_rules() on the server. */
export const CLAIM = {
  maxAccuracyM: 35,
  maxFootSpeedMps: 3.5,
  maxGapS: 120,
  maxGapM: 250,
  vehicleBufferMs: 120_000,
  maxAccuracyCreditM: 10,
  speedSpanS: 10,
  /** private.jump_rules(): a vehicle keeps its speed up over this long; a GPS jump doesn't. */
  sustainS: 60,
  /** A jump may be off by this many times the accuracy the phone reported. */
  jumpAccuracyFactor: 1.5,
} as const;

/** The Wayfinder's gift, in meters on each side (private.hero_settings on the server). */
const WAYFINDER_STRIP_M = 5;

/** How far each side of the path a walk claims: the Cartographers' Guild and the Wayfinder widen it. */
export function walkStripM(hero: HeroId | null | undefined, cartographersGuild: number): number {
  const guild = rules.buildings.cartographersGuild.levels[cartographersGuild - 1]?.effects as { walkingStripM?: number } | undefined;
  return Math.max(rules.walking.walkStripM, guild?.walkingStripM ?? 0) + (hero === 'wayfinder' ? WAYFINDER_STRIP_M : 0);
}

/**
 * How the stretch that ends at a point was covered; null for a walk's first point. 'jump' is a
 * GPS jump: the position hopped faster than walking, as it does between tall buildings, but the
 * player didn't. It clears nothing itself, and unlike 'fast' it spoils nothing around it.
 */
export type SegmentKind = 'walk' | 'fast' | 'jump' | 'gap' | null;

const credit = (p: LocationPoint) => Math.min(Math.max(p.acc ?? 0, 0), CLAIM.maxAccuracyCreditM);

/** Each point's segment kind, for one walk's points in time order. */
export function segmentKinds(points: LocationPoint[]): SegmentKind[] {
  const kinds: SegmentKind[] = [];
  /** Per point: where its stretch without a gap began, and whether it kept up a vehicle's speed over the last sustainS (null: too soon to say). */
  const runs: number[] = [];
  const kept: (boolean | null)[] = [];
  /** Per point: whether what the phone measured there explains a too-fast segment as a jump. */
  const explained: boolean[] = [];
  let run = 0;
  /** The latest points of the stretch at least speedSpanS, and at least sustainS, ago. */
  let span = -1;
  let long = -1;
  for (let i = 0; i < points.length; i++) {
    const q = points[i];
    const p = points[i - 1];
    const gap = i > 0 && ((q.t - p.t) / 1000 > CLAIM.maxGapS || distanceM(p, q) > CLAIM.maxGapM);
    if (gap) {
      run = i;
      span = -1;
      long = -1;
    }
    runs.push(run);
    if (i === 0 || gap) {
      kinds.push(i === 0 ? null : 'gap');
      kept.push(null);
      explained.push(false);
      continue;
    }
    for (let k = Math.max(run, span + 1); k < i && q.t - points[k].t >= CLAIM.speedSpanS * 1000; k++) span = k;
    for (let k = Math.max(run, long + 1); k < i && q.t - points[k].t >= CLAIM.sustainS * 1000; k++) long = k;
    const start = span >= run ? points[span] : p;
    const seconds = (q.t - start.t) / 1000;
    const meters = distanceM(start, q) - (credit(start) + credit(q)) * Math.min(1, seconds / CLAIM.speedSpanS);
    kinds.push(meters / Math.max(seconds, 0.001) > CLAIM.maxFootSpeedMps ? 'fast' : 'walk');
    const from = points[long];
    kept.push(long >= run ? (distanceM(from, q) - credit(from) - credit(q)) / ((q.t - from.t) / 1000) > CLAIM.maxFootSpeedMps : null);
    const over = distanceM(start, q) - CLAIM.maxFootSpeedMps * seconds;
    const speeds = points.slice(span >= run ? span : run, i + 1).map((x) => x.spd);
    explained.push(
      over <= CLAIM.jumpAccuracyFactor * ((start.acc ?? 0) + (q.acc ?? 0)) ||
        // A phone that can't measure speed says null, -1, or 0 every time.
        (speeds.every((v) => v !== null && v >= 0 && v <= CLAIM.maxFootSpeedMps) && speeds.some((v) => v !== null && v > 0)),
    );
  }
  // Too fast for walking, but no vehicle: nothing around it kept the speed up, and what the phone
  // measured explains the hop.
  return kinds.map((kind, i) => {
    if (kind !== 'fast' || !explained[i]) return kind;
    let known = false;
    for (let j = i; j < points.length && runs[j] === runs[i] && points[j].t - points[i].t <= CLAIM.sustainS * 1000; j++) {
      if (kept[j]) return 'fast';
      if (kept[j] === false) known = true;
    }
    return known ? 'jump' : 'fast';
  });
}

/** Adds the cells whose middle is within `radiusM` of the segment a–b. */
function addCellsNear(cells: Set<number>, a: LocationPoint, b: LocationPoint, radiusM: number) {
  const p = lngLatToTileXY(a.lng, a.lat, CELL_ZOOM);
  const q = lngLatToTileXY(b.lng, b.lat, CELL_ZOOM);
  const r = radiusM / cellSizeM((a.lat + b.lat) / 2);
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len2 = dx * dx + dy * dy;
  for (let x = Math.floor(Math.min(p.x, q.x) - r); x <= Math.floor(Math.max(p.x, q.x) + r); x++) {
    for (let y = Math.floor(Math.min(p.y, q.y) - r); y <= Math.floor(Math.max(p.y, q.y) + r); y++) {
      const cx = x + 0.5 - p.x;
      const cy = y + 0.5 - p.y;
      const t = len2 > 0 ? Math.max(0, Math.min(1, (cx * dx + cy * dy) / len2)) : 0;
      if ((cx - t * dx) ** 2 + (cy - t * dy) ** 2 <= r * r) cells.add(cellId(x, y));
    }
  }
}

/** A walk the server hasn't finished deciding about: its points, and up to when it has decided. */
export type UnsettledWalk = { points: LocationPoint[]; settledUntil: number };

/**
 * The cells the walks' undecided stretches clear: every walking segment, and every lone point,
 * that ends after `settledUntil` and has no vehicle-fast movement within 2 minutes of it.
 */
export function freshCells(walks: UnsettledWalk[], stripM: number): Set<number> {
  const cells = new Set<number>();
  for (const walk of walks) {
    const points = walk.points.filter((p) => p.acc !== null && p.acc <= CLAIM.maxAccuracyM);
    const kinds = segmentKinds(points);
    const fast: [number, number][] = [];
    kinds.forEach((kind, i) => {
      if (kind === 'fast') fast.push([points[i - 1].t, points[i].t]);
    });
    const clear = (t0: number, t1: number) =>
      t1 > walk.settledUntil && !fast.some(([f0, f1]) => f0 <= t1 + CLAIM.vehicleBufferMs && f1 >= t0 - CLAIM.vehicleBufferMs);
    const apart = (kind: SegmentKind | undefined) => kind === null || kind === undefined || kind === 'gap';
    points.forEach((q, i) => {
      if (kinds[i] === 'walk') {
        if (clear(points[i - 1].t, q.t)) addCellsNear(cells, points[i - 1], q, stripM);
      } else if (apart(kinds[i]) && apart(kinds[i + 1]) && clear(q.t, q.t)) addCellsNear(cells, q, q, stripM);
    });
  }
  return cells;
}
