// Land as whole cells of the claim grid (zoom 21, lib/geo.ts), so it can be added, compared and
// traced exactly. The server's claimed land is a union of those cells, so its borders run along
// the grid; the phone adds the cells of the walk in progress to it (lib/freshLand.ts) without a
// polygon library and without slivers along the shared edges.
import { CELL_ZOOM, cellFromId, lngLatToTileXY, polygonsOf, type Position, tileXYToLngLat } from './geo';
import type { TerritoryGeoJSON } from './territoryApi';

/**
 * Land by row: for each cell row y, the x where land starts, ends, starts again… (sorted, an
 * even number of them, and no two equal).
 */
export type GridLand = ReadonlyMap<number, readonly number[]>;

export const NO_LAND: GridLand = new Map();

/** Sorts a row's borders and drops pairs of equal ones (land ending where more land starts). */
function tidy(xs: number[]): number[] {
  xs.sort((a, b) => a - b);
  const out: number[] = [];
  for (const x of xs) {
    if (out.length > 0 && out[out.length - 1] === x) out.pop();
    else out.push(x);
  }
  return out;
}

/** Claimed polygons as grid land, or null when a border doesn't follow the grid. */
export function landOf(claimed: TerritoryGeoJSON | null | undefined): GridLand | null {
  const rows = new Map<number, number[]>();
  for (const polygon of polygonsOf(claimed)) {
    for (const ring of polygon) {
      let px = 0;
      let py = 0;
      for (let i = 0; i < ring.length; i++) {
        const t = lngLatToTileXY(ring[i][0], ring[i][1], CELL_ZOOM);
        const x = Math.round(t.x);
        const y = Math.round(t.y);
        // The server rounds coordinates to about 10 cm, well under 1% of a cell.
        if (Math.abs(t.x - x) > 0.1 || Math.abs(t.y - y) > 0.1) return null;
        if (i > 0) {
          if (x !== px && y !== py) return null;
          for (let r = Math.min(y, py); r < Math.max(y, py); r++) {
            const row = rows.get(r);
            if (row) row.push(x);
            else rows.set(r, [x]);
          }
        }
        px = x;
        py = y;
      }
    }
  }
  const land = new Map<number, number[]>();
  for (const [y, xs] of rows) {
    const row = tidy(xs);
    if (row.length > 0) land.set(y, row);
  }
  return land;
}

/** Cells (geo.cellId) as grid land. Each cell once. */
export function landOfCells(cells: Iterable<number>): GridLand {
  const rows = new Map<number, number[]>();
  for (const id of cells) {
    const { x, y } = cellFromId(id);
    const row = rows.get(y);
    if (row) row.push(x, x + 1);
    else rows.set(y, [x, x + 1]);
  }
  const land = new Map<number, number[]>();
  for (const [y, xs] of rows) land.set(y, tidy(xs));
  return land;
}

const NONE: readonly number[] = [];

/** One row of a and b combined: land where `keep(in a, in b)`. */
function combineRow(a: readonly number[], b: readonly number[], keep: (a: boolean, b: boolean) => boolean): number[] {
  const out: number[] = [];
  let i = 0;
  let j = 0;
  let land = false;
  while (i < a.length || j < b.length) {
    const x = Math.min(a[i] ?? Infinity, b[j] ?? Infinity);
    if (a[i] === x) i++;
    if (b[j] === x) j++;
    const now = keep(i % 2 === 1, j % 2 === 1);
    if (now !== land) {
      out.push(x);
      land = now;
    }
  }
  return out;
}

/** The land in a, b, or both. */
export function addLand(a: GridLand, b: GridLand): GridLand {
  const out = new Map(a);
  for (const [y, row] of b) {
    const base = a.get(y);
    out.set(y, base ? combineRow(base, row, (p, q) => p || q) : row);
  }
  return out;
}

/** The land in a and not in b. */
export function withoutLand(a: GridLand, b: GridLand): GridLand {
  const out = new Map<number, readonly number[]>();
  for (const [y, row] of a) {
    const left = combineRow(row, b.get(y) ?? NONE, (p, q) => p && !q);
    if (left.length > 0) out.set(y, left);
  }
  return out;
}

// Directions on the grid (y grows south): east, north, west, south. Turning left is +1.
const DX = [1, 0, -1, 0];
const DY = [0, -1, 0, 1];
const KEY = 2 ** (CELL_ZOOM + 1);
const keyOf = (x: number, y: number) => x * KEY + y;

type Edge = { x: number; y: number; dir: number; length: number };
type GridRing = { points: [number, number][]; area: number };

/** The land's borders as rings with the land on their left: outer rings counterclockwise on the map. */
function ringsOf(land: GridLand): GridRing[] {
  // Border edges by where they start. Two start at a corner where land meets diagonally.
  const from = new Map<number, Edge[]>();
  const add = (x: number, y: number, dir: number, length: number) => {
    const key = keyOf(x, y);
    const at = from.get(key);
    if (at) at.push({ x, y, dir, length });
    else from.set(key, [{ x, y, dir, length }]);
  };
  for (const [y, row] of land) {
    for (let i = 0; i < row.length; i += 2) {
      add(row[i], y, 3, 1); // its west side, going south
      add(row[i + 1], y + 1, 1, 1); // its east side, going north
    }
    // Its north sides going west, and its south sides going east.
    const north = combineRow(row, land.get(y - 1) ?? NONE, (p, q) => p && !q);
    for (let i = 0; i < north.length; i += 2) add(north[i + 1], y, 2, north[i + 1] - north[i]);
    const south = combineRow(row, land.get(y + 1) ?? NONE, (p, q) => p && !q);
    for (let i = 0; i < south.length; i += 2) add(south[i], y + 1, 0, south[i + 1] - south[i]);
  }

  const take = (x: number, y: number, cameFrom: number | null): Edge | null => {
    const key = keyOf(x, y);
    const at = from.get(key);
    if (!at) return null;
    // At a diagonal corner, turning left stays on the same piece of land.
    const i = at.length > 1 && cameFrom !== null ? Math.max(0, at.findIndex((e) => e.dir === (cameFrom + 1) % 4)) : 0;
    const [edge] = at.splice(i, 1);
    if (at.length === 0) from.delete(key);
    return edge;
  };

  const rings: GridRing[] = [];
  for (const start of [...from.keys()]) {
    const sx = Math.floor(start / KEY);
    const sy = start % KEY;
    for (let edge = take(sx, sy, null); edge; edge = take(sx, sy, null)) {
      const edges: Edge[] = [];
      let next: Edge | null = edge;
      while (next) {
        edges.push(next);
        const x: number = next.x + DX[next.dir] * next.length;
        const y: number = next.y + DY[next.dir] * next.length;
        // Back where the ring began, unless the land goes on round this corner.
        if (x === edge.x && y === edge.y) {
          const more: Edge[] = from.get(keyOf(x, y)) ?? [];
          if (!more.some((e) => e.dir === (next!.dir + 1) % 4) || (next.dir + 1) % 4 === edge.dir) break;
        }
        next = take(x, y, next.dir);
      }
      const points: [number, number][] = [];
      edges.forEach((e, i) => {
        if (edges[(i + edges.length - 1) % edges.length].dir !== e.dir) points.push([e.x, e.y]);
      });
      let area = 0;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        area += points[j][1] * points[i][0] - points[j][0] * points[i][1];
      }
      rings.push({ points, area: area / 2 });
    }
  }
  return rings;
}

/** A point in the middle of a cell of land beside a ring. */
function landBeside({ points }: GridRing): [number, number] {
  const [[ax, ay], [bx, by]] = points;
  const dx = Math.sign(bx - ax);
  const dy = Math.sign(by - ay);
  // Half a cell along the first edge, and half a cell to its left.
  return [ax + dx * 0.5 + dy * 0.5, ay + dy * 0.5 - dx * 0.5];
}

function contains({ points }: GridRing, [x, y]: [number, number]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Grid land as polygons in lng/lat, like the server's claimed land: outer ring first, then holes. */
export function polygonsOfLand(land: GridLand): TerritoryGeoJSON {
  const lats = new Map<number, number>();
  const corner = ([x, y]: [number, number]): Position => {
    let lat = lats.get(y);
    if (lat === undefined) {
      lat = tileXYToLngLat(0, y, CELL_ZOOM)[1];
      lats.set(y, lat);
    }
    return [(x / 2 ** CELL_ZOOM) * 360 - 180, lat];
  };
  const toRing = (r: GridRing): Position[] => {
    const ring = r.points.map(corner);
    return [...ring, ring[0]];
  };
  const rings = ringsOf(land);
  // Smallest first, so the first outer ring around a hole is its own.
  const outers = rings
    .filter((r) => r.area > 0)
    .sort((a, b) => a.area - b.area)
    .map((ring) => ({ ring, rings: [toRing(ring)] }));
  for (const hole of rings) {
    if (hole.area > 0) continue;
    const at = landBeside(hole);
    outers.find((o) => contains(o.ring, at))?.rings.push(toRing(hole));
  }
  return {
    type: 'FeatureCollection',
    features: outers.map((o) => ({ type: 'Feature', properties: null, geometry: { type: 'Polygon', coordinates: o.rings } })),
  };
}
