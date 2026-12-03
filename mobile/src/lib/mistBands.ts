// How thick the Mist is at each place, by its distance from the nearest claimed land
// (docs/mist.md, "How the Mist looks"): see-through at the border, thickening with distance,
// and solid from MIST_REACH_M on. The map draws a thin base Mist over all unclaimed land
// (geo.buildFog, exact to the claimed border) and these bands on top: rings of land
// 20 m wide, each a little thicker than the one inside it, then solid Mist beyond 200 m.
//
// How the bands are found: claimed land is drawn onto a grid of points around it (10 m apart,
// coarser for a very large realm), a distance transform gives every point its distance to
// the nearest claimed land, and marching squares trace the 20 m, 40 m … 200 m contours.
// Realms far apart (more than twice the reach) each get their own grid.
import { polygonsOf, signedArea, type Position } from './geo';
import type { TerritoryGeoJSON } from './territoryApi';

/** From this distance from claimed land the Mist is solid. */
export const MIST_REACH_M = 200;
/** Width of each band. */
export const MIST_BAND_M = 20;

/** The finest grid; a larger realm gets a coarser one so it never has more than MAX_POINTS. */
const MIN_STEP_M = 10;
const MAX_POINTS = 150_000;
const M_PER_DEG_LAT = 110_574;
const M_PER_DEG_LNG = 111_320;

/**
 * How much the bands add at `d` meters from claimed land: 0 at the border, 1 (solid) at
 * MIST_REACH_M. It eases in, so the land just past the border stays readable through the thin
 * base Mist and the thickening speeds up further out.
 */
export function mistThickness(d: number): number {
  const t = Math.max(0, Math.min(1, d / MIST_REACH_M));
  return t ** 1.5;
}

/** The Mist's overall opacity at `d` meters, given the base Mist's opacity at the border. */
export function mistOpacity(d: number, base: number): number {
  return 1 - (1 - base) * (1 - mistThickness(d));
}

const LEVELS: number[] = [];
for (let d = MIST_BAND_M; d <= MIST_REACH_M; d += MIST_BAND_M) LEVELS.push(d);

const WORLD_RING: Position[] = [
  [-180, -85.0511],
  [180, -85.0511],
  [180, 85.0511],
  [-180, 85.0511],
  [-180, -85.0511],
];

type Box = [number, number, number, number]; // west, south, east, north

function boxOf(ring: Position[]): Box {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const [x, y] of ring) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [w, s, e, n];
}

/** Groups polygons that come within twice the reach of each other (their bands may touch). */
function clusters(polygons: Position[][][]): Position[][][][] {
  const pad = MIST_REACH_M + 2 * MIN_STEP_M;
  const boxes = polygons.map((p) => {
    const [w, s, e, n] = boxOf(p[0]);
    const dLat = pad / M_PER_DEG_LAT;
    const dLng = pad / (M_PER_DEG_LNG * Math.cos((((s + n) / 2) * Math.PI) / 180));
    return [w - dLng, s - dLat, e + dLng, n + dLat] as Box;
  });
  const parent = polygons.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a][0] - boxes[b][0]);
  for (let a = 0; a < order.length; a++) {
    const A = boxes[order[a]];
    for (let b = a + 1; b < order.length && boxes[order[b]][0] <= A[2]; b++) {
      const B = boxes[order[b]];
      if (B[1] <= A[3] && B[3] >= A[1]) parent[find(order[a])] = find(order[b]);
    }
  }
  const groups = new Map<number, Position[][][]>();
  polygons.forEach((p, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), p]);
  });
  return [...groups.values()];
}

const BIG = 1e20;

/**
 * 1D squared distance transform (Felzenszwalb & Huttenlocher) of f[0..n) into d, with the
 * index each value came from in arg.
 */
function dt1(f: Float64Array, n: number, d: Float64Array, arg: Int32Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    arg[q] = v[k];
  }
}

/** Squared distance from point (px, py) to segment a–b. */
function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const ex = ax + t * dx - px;
  const ey = ay + t * dy - py;
  return ex * ex + ey * ey;
}

type Grid = {
  w: number;
  h: number;
  /** Distance to the nearest claimed land in meters, per point (row-major, row 0 = south). */
  dist: Float32Array;
  toLngLat: (x: number, y: number) => Position;
};

/** Distances to one cluster's claimed land on a grid around it. */
function distanceGrid(polygons: Position[][][]): Grid {
  let [west, south, east, north] = boxOf(polygons[0][0]);
  for (const p of polygons) {
    const [w, s, e, n] = boxOf(p[0]);
    west = Math.min(west, w);
    south = Math.min(south, s);
    east = Math.max(east, e);
    north = Math.max(north, n);
  }
  const mx = M_PER_DEG_LNG * Math.cos((((south + north) / 2) * Math.PI) / 180);
  const my = M_PER_DEG_LAT;
  const spanX = (east - west) * mx + 2 * (MIST_REACH_M + 3 * MIN_STEP_M);
  const spanY = (north - south) * my + 2 * (MIST_REACH_M + 3 * MIN_STEP_M);
  const step = Math.max(MIN_STEP_M, Math.sqrt((spanX * spanY) / MAX_POINTS));
  // Margin past the reach, so the outermost contour closes inside the grid.
  const margin = MIST_REACH_M + 3 * step;
  const x0 = west - margin / mx;
  const y0 = south - margin / my;
  const w = Math.ceil(((east - west) * mx + 2 * margin) / step) + 1;
  const h = Math.ceil(((north - south) * my + 2 * margin) / step) + 1;
  const gx = (lng: number) => ((lng - x0) * mx) / step;
  const gy = (lat: number) => ((lat - y0) * my) / step;

  // Seeds: 0 inside claimed land, the squared distance (in grid steps) to the border for
  // points next to it, BIG elsewhere. Points next to the border remember their nearest edge.
  const f = new Float64Array(w * h).fill(BIG);
  const nearestEdge = new Int32Array(w * h).fill(-1);
  const edges: number[] = []; // ax, ay, bx, by per edge
  const crossings: number[][] = Array.from({ length: h }, () => []);
  for (const poly of polygons) {
    for (const ring of poly) {
      for (let i = 1; i < ring.length; i++) {
        const ax = gx(ring[i - 1][0]);
        const ay = gy(ring[i - 1][1]);
        const bx = gx(ring[i][0]);
        const by = gy(ring[i][1]);
        const edge = edges.length / 4;
        edges.push(ax, ay, bx, by);
        // Scanline crossings for the inside fill (even-odd over all rings).
        const lo = Math.ceil(Math.min(ay, by));
        const hi = Math.ceil(Math.max(ay, by)) - 1;
        if (ay !== by) {
          for (let j = Math.max(0, lo); j <= Math.min(h - 1, hi); j++) crossings[j].push(ax + ((j - ay) * (bx - ax)) / (by - ay));
        }
        // Exact distances for the points around the edge.
        const i0 = Math.max(0, Math.floor(Math.min(ax, bx)) - 1);
        const i1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx)) + 1);
        const j0 = Math.max(0, Math.floor(Math.min(ay, by)) - 1);
        const j1 = Math.min(h - 1, Math.ceil(Math.max(ay, by)) + 1);
        for (let j = j0; j <= j1; j++) {
          for (let x = i0; x <= i1; x++) {
            const d2 = segDist2(x, j, ax, ay, bx, by);
            if (d2 < f[j * w + x]) {
              f[j * w + x] = d2;
              nearestEdge[j * w + x] = edge;
            }
          }
        }
      }
    }
  }
  const inside = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const xs = crossings[j].sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k]));
      const to = Math.min(w - 1, Math.floor(xs[k + 1]));
      for (let x = from; x <= to; x++) {
        f[j * w + x] = 0;
        inside[j * w + x] = 1;
      }
    }
  }

  // Separable distance transform, columns then rows, finding each point's nearest seed. The
  // distance is then measured exactly to that seed's edge: adding up the seeds' own distances
  // through the transform would come out up to a grid step short.
  const n = Math.max(w, h);
  const buf = new Float64Array(n);
  const out = new Float64Array(n);
  const arg = new Int32Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const fromRow = new Int32Array(w * h);
  const g = new Float64Array(w * h);
  for (let x = 0; x < w; x++) {
    for (let j = 0; j < h; j++) buf[j] = f[j * w + x];
    dt1(buf, h, out, arg, v, z);
    for (let j = 0; j < h; j++) {
      g[j * w + x] = out[j];
      fromRow[j * w + x] = arg[j];
    }
  }
  const dist = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let x = 0; x < w; x++) buf[x] = g[j * w + x];
    dt1(buf, w, out, arg, v, z);
    for (let x = 0; x < w; x++) {
      const p = j * w + x;
      if (inside[p]) continue;
      const e = nearestEdge[fromRow[j * w + arg[x]] * w + arg[x]];
      const d2 = e >= 0 ? segDist2(x, j, edges[4 * e], edges[4 * e + 1], edges[4 * e + 2], edges[4 * e + 3]) : out[x];
      dist[p] = Math.sqrt(d2) * step;
    }
  }

  return { w, h, dist, toLngLat: (x, y) => [x0 + (x * step) / mx, y0 + (y * step) / my] };
}

/**
 * Marching squares: for each level, the closed rings where the distance crosses it, in grid
 * coordinates, each with the nearer land (distance below the level) on its left, so rings
 * around near land run counterclockwise. The grid's edge is beyond every level, so all close.
 */
function contours(grid: Grid, levels: number[]): Position[][][] {
  const { w, h, dist } = grid;
  const lo = levels[0];
  const hi = levels[levels.length - 1];
  const next = levels.map(() => new Map<number, number>());
  const points = levels.map(() => new Map<number, Position>());
  // Edge keys: 2·(j·w + i) for the edge east of point (i, j), +1 for the edge north of it.
  const point = (li: number, key: number): Position => {
    let p = points[li].get(key);
    if (!p) {
      const L = levels[li];
      const base = key >> 1;
      const i = base % w;
      const j = (base - i) / w;
      const va = dist[base];
      if (key & 1) {
        const t = (L - va) / (dist[base + w] - va);
        p = [i, j + t];
      } else {
        const t = (L - va) / (dist[base + 1] - va);
        p = [i + t, j];
      }
      points[li].set(key, p);
    }
    return p;
  };
  const vals = [0, 0, 0, 0];
  const keys = [0, 0, 0, 0];
  const inside = [false, false, false, false];
  const exits: number[] = [];
  for (let j = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const c = j * w + i;
      // Corners counterclockwise from the south-west: (i,j) (i+1,j) (i+1,j+1) (i,j+1).
      vals[0] = dist[c];
      vals[1] = dist[c + 1];
      vals[2] = dist[c + w + 1];
      vals[3] = dist[c + w];
      const mn = Math.min(vals[0], vals[1], vals[2], vals[3]);
      const mx = Math.max(vals[0], vals[1], vals[2], vals[3]);
      if (mx < lo || mn >= hi + 1e-9) continue;
      // The edge from corner k to corner k+1: south, east, north, west.
      keys[0] = 2 * c;
      keys[1] = 2 * (c + 1) + 1;
      keys[2] = 2 * (c + w);
      keys[3] = 2 * c + 1;
      for (let li = 0; li < levels.length; li++) {
        const L = levels[li];
        if (L <= mn || L > mx) continue;
        for (let k = 0; k < 4; k++) inside[k] = vals[k] < L;
        exits.length = 0;
        for (let k = 0; k < 4; k++) if (inside[k] && !inside[(k + 1) & 3]) exits.push(k);
        const saddle = exits.length === 2;
        const joined = saddle && (vals[0] + vals[1] + vals[2] + vals[3]) / 4 < L;
        for (const k of exits) {
          // An exit runs to the next entry going counterclockwise, except across a saddle
          // whose middle is far: then to the previous one.
          let e = k;
          for (let s = 1; s < 4; s++) {
            const m = saddle && !joined ? (k - s + 4) & 3 : (k + s) & 3;
            if (!inside[m] && inside[(m + 1) & 3]) {
              e = m;
              break;
            }
          }
          next[li].set(keys[k], keys[e]);
        }
      }
    }
  }
  return levels.map((_, li) => {
    const rings: Position[][] = [];
    const links = next[li];
    for (const start of links.keys()) {
      if (!links.has(start)) continue;
      const ring: Position[] = [];
      let key: number | undefined = start;
      while (key !== undefined && links.has(key)) {
        ring.push(point(li, key));
        const to: number = links.get(key)!;
        links.delete(key);
        key = to;
      }
      if (ring.length >= 3) rings.push([...ring, ring[0]]);
    }
    return rings;
  });
}

/** Douglas–Peucker on a closed ring (first point repeated last). */
function simplify(ring: Position[], tolerance: number): Position[] {
  const keep = new Uint8Array(ring.length);
  keep[0] = 1;
  keep[ring.length - 1] = 1;
  // Split at the point farthest from the start, so neither half is degenerate.
  let far = 0;
  let farD = -1;
  for (let i = 1; i < ring.length - 1; i++) {
    const d = (ring[i][0] - ring[0][0]) ** 2 + (ring[i][1] - ring[0][1]) ** 2;
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  keep[far] = 1;
  const stack: [number, number][] = [
    [0, far],
    [far, ring.length - 1],
  ];
  const tol2 = tolerance * tolerance;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1;
    let bestD = tol2;
    for (let i = a + 1; i < b; i++) {
      const d = segDist2(ring[i][0], ring[i][1], ring[a][0], ring[a][1], ring[b][0], ring[b][1]);
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return ring.filter((_, i) => keep[i]);
}

function pointInRing([x, y]: Position, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Polygons from rings that each have the region on their left: counterclockwise rings are
 * outer rings, clockwise ones holes, each hole going to the smallest outer ring around it.
 */
function assemble(rings: Position[][]): Position[][][] {
  const outers: { ring: Position[]; box: Box; area: number; holes: Position[][] }[] = [];
  const holes: Position[][] = [];
  for (const r of rings) {
    const a = signedArea(r);
    if (a > 0) outers.push({ ring: r, box: boxOf(r), area: a, holes: [] });
    else if (a < 0) holes.push(r);
  }
  // Smallest first, so the first outer ring around a hole is its own.
  outers.sort((a, b) => a.area - b.area);
  for (const hole of holes) {
    const [w, s, e, n] = boxOf(hole);
    const owner = outers.find(
      (o) => o.box[0] <= w && o.box[1] <= s && o.box[2] >= e && o.box[3] >= n && pointInRing(hole[0], o.ring),
    );
    owner?.holes.push(hole);
  }
  return outers.map((o) => [o.ring, ...o.holes]);
}

const round = (p: Position): Position => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6];

/**
 * The Mist's bands around claimed land: features with `t`, how much each band adds on top of
 * the base Mist (mistThickness at its middle, 1 for the solid Mist past MIST_REACH_M). With no
 * claimed land, the whole world is solid Mist.
 */
export function buildMistBands(claimed: TerritoryGeoJSON | null | undefined): GeoJSON.FeatureCollection {
  // Per level, the contour rings (near land on the left) of every cluster, in lng/lat.
  const byLevel: Position[][][] = LEVELS.map(() => []);
  for (const cluster of clusters(polygonsOf(claimed))) {
    const grid = distanceGrid(cluster);
    contours(grid, LEVELS).forEach((rings, li) => {
      for (const r of rings) {
        const s = simplify(r, 0.25);
        if (s.length >= 4) byLevel[li].push(s.map(([x, y]) => round(grid.toLngLat(x, y))));
      }
    });
  }
  const reversed = (rings: Position[][]) => rings.map((r) => [...r].reverse());

  const features: GeoJSON.Feature[] = [];
  const add = (t: number, rings: Position[][]) => {
    const polygons = assemble(rings);
    if (polygons.length === 0) return;
    features.push({
      type: 'Feature',
      properties: { t: Math.round(t * 1000) / 1000 },
      geometry: { type: 'MultiPolygon', coordinates: polygons },
    });
  };
  // Band k: between LEVELS[k] and LEVELS[k + 1].
  for (let k = 0; k + 1 < LEVELS.length; k++) {
    add(mistThickness((LEVELS[k] + LEVELS[k + 1]) / 2), [...reversed(byLevel[k]), ...byLevel[k + 1]]);
  }
  add(1, [WORLD_RING, ...reversed(byLevel[LEVELS.length - 1])]);
  return { type: 'FeatureCollection', features };
}
