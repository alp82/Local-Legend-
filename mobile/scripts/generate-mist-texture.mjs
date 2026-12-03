// Paints the Mist's textures (docs/mist.md, "How the Mist looks"): seamless, partly transparent
// tiles the map repeats over every unwalked place (fill-pattern), on top of the Mist's flat
// deep purple-blue.
//   mist-clouds   layered soft clouds, always shown
//   mist-swirl-a  thin swirling wisps and a few faint gold specks
//   mist-swirl-b  the same with other swirls and specks; the map cross-fades the two slowly,
//                 so the Mist drifts and the specks glimmer
// Writes assets/overlays/<name>.png at 1x and 2x (soft enough not to need 3x). Built-in
// modules only. Run from mobile/:
//   node scripts/generate-mist-texture.mjs
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resize, writePng } from './png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'assets', 'overlays');

const SIZE_DP = 320; // one tile on screen
const PX = SIZE_DP * 2; // painted at 2x

const CLOUD_DEEP = [46, 40, 108];
const CLOUD_LIGHT = [128, 120, 206];
const WISP = [184, 180, 240];
const GOLD = [255, 206, 104];
const GOLD_CORE = [255, 241, 196];

function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const smoothstep = (a, b, t) => {
  const x = clamp01((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};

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

/** Fractal noise, each octave with a whole-number period so every octave tiles. */
function fbm(u, v, base, s, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(u, v, base << o, s + o * 31);
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);

/** Paints a tile from a function (u, v) → [r, g, b, a] with a in 0..1. */
function paint(fn) {
  const data = Buffer.alloc(PX * PX * 4);
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      const [r, g, b, a] = fn(x / PX, y / PX);
      const o = (y * PX + x) * 4;
      data[o] = Math.round(r);
      data[o + 1] = Math.round(g);
      data[o + 2] = Math.round(b);
      data[o + 3] = Math.round(clamp01(a) * 255);
    }
  }
  return { width: PX, height: PX, data };
}

/** Layered clouds: big soft banks with smaller billows over them, darker where thin. */
function clouds(seed) {
  return paint((u, v) => {
    const qx = fbm(u, v, 2, seed);
    const qy = fbm(u, v, 2, seed + 101);
    const big = smoothstep(0.38, 0.78, fbm(u + 0.35 * qx, v + 0.35 * qy, 3, seed + 7));
    const mid = smoothstep(0.45, 0.85, fbm(u - 0.3 * qy, v + 0.3 * qx, 5, seed + 19));
    const c = 1 - (1 - big) * (1 - 0.7 * mid);
    return [...mix(CLOUD_DEEP, CLOUD_LIGHT, Math.pow(c, 0.9)), 0.1 + 0.6 * c];
  });
}

/** Thin bright wisps curling through the tile, where a twice-warped noise crosses its middle. */
function swirl(seed) {
  return paint((u, v) => {
    const qx = fbm(u, v, 2, seed);
    const qy = fbm(u, v, 2, seed + 101);
    const rx = fbm(u + 0.6 * qx, v + 0.6 * qy, 3, seed + 3);
    const ry = fbm(u + 0.6 * qy, v - 0.6 * qx, 3, seed + 5);
    const r = fbm(u + 0.45 * rx, v + 0.45 * ry, 3, seed + 13);
    const wisp = Math.pow(1 - Math.min(1, Math.abs(r - 0.5) * 3.4), 3);
    const fade = smoothstep(0.3, 0.7, fbm(u, v, 2, seed + 47, 3)); // wisps come and go
    return [...WISP, wisp * (0.25 + 0.4 * fade)];
  });
}

/** Faint gold specks: a soft glow with a bright core, a few with a little four-point flare. */
function specks(image, seed, count) {
  const { data } = image;
  let n = 0;
  const rand = () => hash(n++, seed, 977);
  for (let i = 0; i < count; i++) {
    const cx = rand() * PX;
    const cy = rand() * PX;
    const strength = 0.55 + 0.45 * rand();
    const core = 1.1 + 1.3 * rand();
    const halo = 5 + 5 * rand();
    const flare = rand() < 0.25;
    const reach = Math.ceil(flare ? 22 : halo * 3);
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const d2 = dx * dx + dy * dy;
        const c = Math.exp(-d2 / (2 * core * core));
        let a = c + 0.35 * Math.exp(-d2 / (2 * halo * halo));
        if (flare) a += 0.4 * (Math.exp(-Math.abs(dx) / 0.9 - Math.abs(dy) / 7) + Math.exp(-Math.abs(dy) / 0.9 - Math.abs(dx) / 7));
        a = Math.min(1, a * strength);
        if (a < 0.01) continue;
        const color = mix(GOLD, GOLD_CORE, Math.min(1, c * 1.2));
        const px = (((Math.round(cx + dx) % PX) + PX) % PX);
        const py = (((Math.round(cy + dy) % PX) + PX) % PX);
        const o = (py * PX + px) * 4;
        // "Over" onto the transparent wisps.
        const under = data[o + 3] / 255;
        const out = a + under * (1 - a);
        for (let k = 0; k < 3; k++) data[o + k] = Math.round((color[k] * a + data[o + k] * under * (1 - a)) / out);
        data[o + 3] = Math.round(out * 255);
      }
    }
  }
  return image;
}

mkdirSync(outDir, { recursive: true });
for (const old of ['mist-pattern.png', 'mist-pattern@2x.png', 'mist-pattern@3x.png']) rmSync(join(outDir, old), { force: true });

const tiles = {
  'mist-clouds': clouds(11),
  'mist-swirl-a': specks(swirl(23), 5, 11),
  'mist-swirl-b': specks(swirl(41), 8, 11),
};
for (const [name, image] of Object.entries(tiles)) {
  writeFileSync(join(outDir, `${name}.png`), writePng(resize(image, SIZE_DP, SIZE_DP)));
  writeFileSync(join(outDir, `${name}@2x.png`), writePng(image));
  console.log(`${name}: ${SIZE_DP} dp tile`);
}
