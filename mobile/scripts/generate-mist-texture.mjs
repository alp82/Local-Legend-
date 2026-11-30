// Paints the Full Mist texture: a seamless tile of swirling night clouds with pale wisps and a
// few faint gold glints, a hint that something waits under the Mist. The map repeats it over
// every unwalked place (fill-pattern), so it must tile without seams. Writes
// assets/overlays/mist-pattern.png at 1x, 2x and 3x. Built-in modules only. Run from mobile/:
//   node scripts/generate-mist-texture.mjs
// Change SEED for a different but equally seamless pattern.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resize, writePng } from './png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'assets', 'overlays');

const SIZE_DP = 256; // one tile on screen
const PX = SIZE_DP * 3; // painted at 3x, then scaled down
const SEED = 7;

// Cool, desaturated Mist palette from the design document (section 22), taken darker so the
// Full Mist reads as unknown rather than as weather: deep shadow → body → wisps.
const STOPS = [
  [0.0, [24, 26, 44]],
  [0.35, [44, 47, 74]],
  [0.6, [78, 78, 112]],
  [0.82, [128, 124, 160]],
  [1.0, [190, 186, 216]],
];
const GOLD = [232, 178, 58];

function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Value noise on a lattice of `period` cells that wraps, so the tile repeats seamlessly. */
function noise(u, v, period, s) {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const w = (n) => ((n % period) + period) % period;
  const a = hash(w(x0), w(y0), s);
  const b = hash(w(x0 + 1), w(y0), s);
  const c = hash(w(x0), w(y0 + 1), s);
  const d = hash(w(x0 + 1), w(y0 + 1), s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Fractal noise: 5 octaves, each with a whole-number period so every octave tiles. */
function fbm(u, v, base, s) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < 5; o++) {
    sum += amp * noise(u, v, base << o, s + o * 31);
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

function palette(t) {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < STOPS.length; i++) {
    const [t1, c1] = STOPS[i];
    const [t0, c0] = STOPS[i - 1];
    if (t <= t1) {
      const k = (t - t0) / (t1 - t0);
      return c0.map((c, j) => c + (c1[j] - c) * k);
    }
  }
  return STOPS[STOPS.length - 1][1];
}

const data = Buffer.alloc(PX * PX * 4);
for (let y = 0; y < PX; y++) {
  for (let x = 0; x < PX; x++) {
    const u = x / PX;
    const v = y / PX;
    // Domain warp: offsets are themselves tiling noise, so the swirl stays seamless.
    const qx = fbm(u, v, 3, SEED);
    const qy = fbm(u, v, 3, SEED + 101);
    const body = fbm(u + 0.35 * qx, v + 0.35 * qy, 3, SEED + 7);
    // Wisps: thin bright ridges where a second warped noise crosses its middle.
    const r = fbm(u + 0.5 * qy, v + 0.5 * qx, 4, SEED + 13);
    const wisp = Math.pow(1 - Math.min(1, Math.abs(r - 0.5) * 2.6), 2.5);
    const t = 0.1 + (body - 0.3) * 1.05 + wisp * 0.22;
    const c = palette(t);
    const o = (y * PX + x) * 4;
    data[o] = c[0];
    data[o + 1] = c[1];
    data[o + 2] = c[2];
    data[o + 3] = 255;
  }
}

// A few faint glints, each a soft gold point with a little cross flare, drawn wrapping
// around the tile edges.
const glints = [
  [0.21, 0.33, 1],
  [0.68, 0.17, 0.7],
  [0.83, 0.71, 0.9],
  [0.37, 0.86, 0.6],
];
for (const [gu, gv, strength] of glints) {
  const cx = gu * PX;
  const cy = gv * PX;
  const reach = 20;
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const d = Math.hypot(dx, dy);
      const core = Math.exp(-(d * d) / 10);
      const flare = Math.exp(-Math.abs(dx) / 1.2) * Math.exp(-Math.abs(dy) / 9) + Math.exp(-Math.abs(dy) / 1.2) * Math.exp(-Math.abs(dx) / 9);
      const halo = Math.exp(-(d * d) / 120) * 0.35;
      const a = Math.min(1, (core + flare * 0.5 + halo) * 0.55 * strength);
      if (a < 0.01) continue;
      const px = (((Math.round(cx + dx) % PX) + PX) % PX);
      const py = (((Math.round(cy + dy) % PX) + PX) % PX);
      const o = (py * PX + px) * 4;
      for (let k = 0; k < 3; k++) data[o + k] = Math.round(data[o + k] + (GOLD[k] - data[o + k]) * a);
    }
  }
}

mkdirSync(outDir, { recursive: true });
const image = { width: PX, height: PX, data };
for (const scale of [1, 2, 3]) {
  const suffix = scale === 1 ? '' : `@${scale}x`;
  const out = scale === 3 ? image : resize(image, SIZE_DP * scale, SIZE_DP * scale);
  writeFileSync(join(outDir, `mist-pattern${suffix}.png`), writePng(out));
}
console.log(`mist-pattern: ${SIZE_DP} dp tile`);
