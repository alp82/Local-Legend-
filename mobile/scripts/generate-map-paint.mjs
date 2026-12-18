// Paints the map art that isn't from the art sheets (docs/art.md, "The map, zoomed out" and
// "Glow and flags"):
//   assets/overlays/land-{meadow,forest,field,water}.png  seamless textures for the land when
//     zoomed out past the painted Legend map (components/painted-land-layer.tsx)
//   assets/map/home-castle-<1-3>-glow.png  a gold ring of light around the castle's base, at each look
//   assets/map/<mine>-<1-3>-glow.png       the front half of that ring, for a mine's base
//   assets/map/camp-<kind>-glow.png  red light at the front of a monster lair's base
//   assets/map/<mine>-<1-3>-flag.png       a flag with the mine's resource, for a captured mine
//   assets/map/cache-tag.png         the dark pill with a gold rim under a detour chest, behind
//     the time it adds ("+5 min")
// Each glow and flag is drawn on the canvas of the art it goes with, grown by a margin, so the
// map can draw it with the same size and anchor as the art (see GLOW_PAD in map-layers.tsx).
// Built-in modules only. Run from mobile/:
//   node scripts/generate-map-paint.mjs
// Add --preview to also write the art with its glow and flag to ../.preview/ for a look.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readPng, resize, writePng } from './png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mapDir = join(root, 'assets', 'map');
const overlayDir = join(root, 'assets', 'overlays');
const preview = process.argv.includes('--preview');

// ---------------------------------------------------------------------------
// Noise
// ---------------------------------------------------------------------------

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
const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);

/** Value noise on a lattice of `period` cells that wraps, so a tile repeats seamlessly. */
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

function fbm(u, v, base, s, octaves = 4) {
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

/** Distance to the nearest of `n`×`n` jittered points on a wrapping grid, and that point's id. */
function cells(u, v, n, s) {
  const gx = u * n;
  const gy = v * n;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let best = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const x = cx + i;
      const y = cy + j;
      const wx = ((x % n) + n) % n;
      const wy = ((y % n) + n) % n;
      const px = x + 0.15 + 0.7 * hash(wx, wy, s);
      const py = y + 0.15 + 0.7 * hash(wx, wy, s + 7);
      const d = Math.hypot(gx - px, gy - py);
      if (d < best) {
        best = d;
        id = hash(wx, wy, s + 13);
      }
    }
  }
  return { d: best, id };
}

/** An image from a function (x, y) → [r, g, b, a], a in 0..1. */
function draw(width, height, fn) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = fn(x, y);
      const o = (y * width + x) * 4;
      data[o] = Math.round(Math.max(0, Math.min(255, r)));
      data[o + 1] = Math.round(Math.max(0, Math.min(255, g)));
      data[o + 2] = Math.round(Math.max(0, Math.min(255, b)));
      data[o + 3] = Math.round(clamp01(a) * 255);
    }
  }
  return { width, height, data };
}

// ---------------------------------------------------------------------------
// Land textures: soft, so they read as painted ground at any zoom
// ---------------------------------------------------------------------------

const TEX_DP = 128;
const TEX = TEX_DP * 2;

const TEXTURES = {
  // Sunlit grass: soft patches of lighter and deeper green with a fine speckle.
  'land-meadow': (u, v) => {
    const n = fbm(u, v, 4, 1);
    const fine = noise(u, v, 64, 5);
    let c = mix([92, 138, 58], [146, 182, 82], smoothstep(0.3, 0.7, n));
    c = mix(c, [178, 202, 104], smoothstep(0.78, 0.95, fine) * 0.5);
    c = mix(c, [70, 112, 48], smoothstep(0.25, 0.05, fine) * 0.35);
    return [...c, 1];
  },
  // Treetops seen from above: round crowns, lit from the top left, on a dark floor.
  'land-forest': (u, v) => {
    const { d, id } = cells(u, v, 10, 3);
    const lx = cells(u - 0.012, v - 0.012, 10, 3).d;
    const crown = smoothstep(0.62, 0.5, d);
    const light = smoothstep(0.5, 0.1, lx) * 0.55;
    const tone = mix([46, 92, 44], [66, 116, 52], id);
    let c = mix([30, 62, 34], tone, crown);
    c = mix(c, [124, 164, 74], light * crown);
    return [...c, 1];
  },
  // Rows of ripening crops in warm gold.
  'land-field': (u, v) => {
    const rows = 0.5 + 0.5 * Math.sin((v + 0.03 * Math.sin(u * Math.PI * 2)) * Math.PI * 2 * 12);
    const n = fbm(u, v, 4, 9);
    let c = mix([196, 164, 82], [226, 196, 110], smoothstep(0.35, 0.75, n));
    c = mix(c, [168, 136, 64], (1 - rows) * 0.45);
    return [...c, 1];
  },
  // Blue water with soft light ripples.
  'land-water': (u, v) => {
    const n = fbm(u, v, 3, 17);
    const wave = 0.5 + 0.5 * Math.sin((v * 10 + n * 3) * Math.PI * 2);
    let c = mix([44, 112, 168], [64, 138, 194], smoothstep(0.3, 0.7, n));
    c = mix(c, [132, 190, 222], smoothstep(0.85, 1, wave) * 0.45);
    return [...c, 1];
  },
};

// ---------------------------------------------------------------------------
// Glow and flags
// ---------------------------------------------------------------------------

const GOLD_CORE = [255, 240, 176];
const GOLD = [255, 196, 70];
const RED_CORE = [255, 150, 110];
const RED = [240, 36, 22];

/**
 * The art each glow goes with: its base as an ellipse (center and radii, in the art's pixels)
 * and the margin the glow canvas adds around the art. `front` lights only the near half, as
 * for a mine; the castle gets the whole ring. `anchor` is the art's icon-anchor on the map.
 */
const ART = {
  'home-castle-1': { cx: 95, cy: 164, rx: 92, ry: 26, pad: [16, 24], front: false, anchor: 'bottom' },
  'home-castle-2': { cx: 113, cy: 190, rx: 109, ry: 31, pad: [16, 24], front: false, anchor: 'bottom' },
  'home-castle-3': { cx: 118, cy: 215, rx: 114, ry: 32, pad: [16, 24], front: false, anchor: 'bottom' },
  'gold-mine-1': { cx: 100, cy: 122, rx: 96, ry: 24, pad: [16, 40], front: true, anchor: 'center', resource: 'gold' },
  'gold-mine-2': { cx: 118, cy: 171, rx: 114, ry: 29, pad: [16, 40], front: true, anchor: 'center', resource: 'gold' },
  'gold-mine-3': { cx: 134, cy: 181, rx: 130, ry: 33, pad: [16, 40], front: true, anchor: 'center', resource: 'gold' },
  'quarry-1': { cx: 80, cy: 118, rx: 78, ry: 22, pad: [16, 40], front: true, anchor: 'center', resource: 'stone' },
  'quarry-2': { cx: 90, cy: 134, rx: 87, ry: 25, pad: [16, 40], front: true, anchor: 'center', resource: 'stone' },
  'quarry-3': { cx: 104, cy: 182, rx: 101, ry: 28, pad: [16, 40], front: true, anchor: 'center', resource: 'stone' },
  'sawmill-1': { cx: 97, cy: 142, rx: 94, ry: 24, pad: [16, 40], front: true, anchor: 'center', resource: 'wood' },
  'sawmill-2': { cx: 118, cy: 147, rx: 115, ry: 29, pad: [16, 40], front: true, anchor: 'center', resource: 'wood' },
  'sawmill-3': { cx: 126, cy: 192, rx: 123, ry: 31, pad: [16, 40], front: true, anchor: 'center', resource: 'wood' },
};

/** The glow canvas: the art's, grown by the margin (only below, for a bottom anchor). */
function canvasOf(art, a) {
  const [px, py] = a.pad;
  return {
    width: art.width + 2 * px,
    height: art.height + (a.anchor === 'bottom' ? py : 2 * py),
    ox: px,
    oy: a.anchor === 'bottom' ? 0 : py,
  };
}

function glow(art, a, [edge, hot] = [GOLD, GOLD_CORE]) {
  const c = canvasOf(art, a);
  const cx = a.cx + c.ox;
  const cy = a.cy + c.oy;
  return draw(c.width, c.height, (x, y) => {
    const dx = (x + 0.5 - cx) / a.rx;
    const dy = (y + 0.5 - cy) / a.ry;
    const d = Math.hypot(dx, dy);
    // Distance from the ring in pixels, roughly: the ellipse's radius in this direction.
    const along = d > 0 ? Math.hypot(dx * a.rx, dy * a.ry) / d : a.ry;
    const off = Math.abs(d - 1) * along;
    const core = Math.exp(-((off / 3.2) ** 2));
    const halo = Math.exp(-((off / 12) ** 2)) * 0.65;
    const floor = d < 1 ? (1 - d * d) * 0.22 : 0;
    // A mine lights the near half, fading out toward its sides.
    const sin = d > 0 ? dy / d : 0;
    const w = a.front ? smoothstep(-0.35, 0.45, sin) : 0.75 + 0.25 * smoothstep(-0.6, 0.6, sin);
    const alpha = clamp01((core + halo + floor) * w);
    const color = mix(edge, hot, clamp01(core * 1.2));
    return [...color, alpha];
  });
}

/** Whether (x, y) is inside a polygon given as [[x, y], …]. */
function inside(pts, x, y) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** The flag for a captured mine: a pole at the base's right, a navy banner with gold edges and the resource. */
function flag(art, a, icon) {
  const c = canvasOf(art, a);
  const poleX = a.cx + c.ox + a.rx * 0.8;
  const poleBottom = a.cy + c.oy - a.ry * 0.1;
  const poleTop = c.oy - 22;
  const bw = Math.round(art.width * 0.22);
  const bh = Math.round(bw * 1.28);
  const bx = poleX - bw - 2;
  const by = poleTop + 10;
  const notch = bh * 0.2;
  const banner = [
    [bx, by],
    [bx + bw, by],
    [bx + bw, by + bh],
    [bx + bw / 2, by + bh - notch],
    [bx, by + bh],
  ];
  const inner = [
    [bx + 3.5, by + 3.5],
    [bx + bw - 3.5, by + 3.5],
    [bx + bw - 3.5, by + bh - 4.5],
    [bx + bw / 2, by + bh - notch - 3.5],
    [bx + 3.5, by + bh - 4.5],
  ];
  const iconSize = Math.round(bw * 0.8);
  const ico = resize(icon, iconSize, iconSize);
  const ix = Math.round(bx + (bw - iconSize) / 2);
  const iy = Math.round(by + bh * 0.12);
  const S = 3; // samples per side
  return draw(c.width, c.height, (x, y) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let al = 0;
    for (let sy = 0; sy < S; sy++) {
      for (let sx = 0; sx < S; sx++) {
        const px = x + (sx + 0.5) / S;
        const py = y + (sy + 0.5) / S;
        let col = null;
        // The finial, the crossbar and the pole.
        if (Math.hypot(px - poleX, py - (poleTop + 2)) < 4.5) col = [250, 214, 110];
        else if (py >= by - 3 && py <= by + 1 && px >= bx - 3 && px <= poleX + 2) col = [214, 170, 72];
        else if (Math.abs(px - poleX) <= 2.2 && py >= poleTop && py <= poleBottom) col = px < poleX ? [122, 84, 48] : [86, 58, 34];
        else if (inside(banner, px, py)) {
          if (inside(inner, px, py)) {
            const shade = 1 - 0.18 * ((px - bx) / bw);
            col = [30 * shade, 46 * shade, 92 * shade];
          } else col = [222, 178, 78];
        }
        if (col) {
          r += col[0];
          g += col[1];
          b += col[2];
          al += 1;
        }
      }
    }
    const n = S * S;
    if (al === 0) return [0, 0, 0, 0];
    let out = [r / al, g / al, b / al, al / n];
    // The resource over the banner.
    const qx = x - ix;
    const qy = y - iy;
    if (qx >= 0 && qy >= 0 && qx < iconSize && qy < iconSize) {
      const o = (qy * iconSize + qx) * 4;
      const ia = ico.data[o + 3] / 255;
      if (ia > 0) out = [...mix(out.slice(0, 3), [ico.data[o], ico.data[o + 1], ico.data[o + 2]], ia), Math.max(out[3], ia)];
    }
    return out;
  });
}

/** `top` drawn over `base` at (x, y), both straight-alpha RGBA. */
function overAt(base, top, x0, y0) {
  const out = { width: base.width, height: base.height, data: Buffer.from(base.data) };
  for (let y = 0; y < top.height; y++) {
    for (let x = 0; x < top.width; x++) {
      const bx = x + x0;
      const by = y + y0;
      if (bx < 0 || by < 0 || bx >= base.width || by >= base.height) continue;
      const t = (y * top.width + x) * 4;
      const b = (by * base.width + bx) * 4;
      const ta = top.data[t + 3] / 255;
      const ba = out.data[b + 3] / 255;
      const a = ta + ba * (1 - ta);
      for (let k = 0; k < 3; k++) {
        out.data[b + k] = a > 0 ? Math.round((top.data[t + k] * ta + out.data[b + k] * ba * (1 - ta)) / a) : 0;
      }
      out.data[b + 3] = Math.round(a * 255);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------

for (const [name, fn] of Object.entries(TEXTURES)) {
  const img = draw(TEX, TEX, (x, y) => fn(x / TEX, y / TEX));
  writeFileSync(join(overlayDir, `${name}@2x.png`), writePng(img));
  writeFileSync(join(overlayDir, `${name}.png`), writePng(resize(img, TEX_DP, TEX_DP)));
}

if (preview) mkdirSync(join(root, '..', '.preview'), { recursive: true });
for (const [name, a] of Object.entries(ART)) {
  const art = readPng(readFileSync(join(mapDir, `${name}.png`)));
  const g = glow(art, a);
  writeFileSync(join(mapDir, `${name}-glow.png`), writePng(g));
  const c = canvasOf(art, a);
  let shown = overAt(g, art, c.ox, c.oy);
  if (a.resource) {
    const icon = readPng(readFileSync(join(root, 'assets', 'ui', `resource-${a.resource}@3x.png`)));
    const f = flag(art, a, icon);
    writeFileSync(join(mapDir, `${name}-flag.png`), writePng(f));
    shown = overAt(shown, f, 0, 0);
  }
  if (preview) {
    const bg = draw(shown.width, shown.height, (x, y) => [...TEXTURES['land-meadow']((x % TEX) / TEX, (y % TEX) / TEX)]);
    writeFileSync(join(root, '..', '.preview', `${name}.png`), writePng(overAt(bg, shown, 0, 0)));
  }
}
// A lair's light, at 1x, 2x and 3x like its art: the canvas is the art's plus LAIR_PAD dp at the
// sides and below (LAIR_GLOW_PAD in map-layers.tsx).
const LAIR_PAD = 8;
for (const [kind, dp] of Object.entries({ raiders: 42, warband: 50, stronghold: 58 })) {
  const art = readPng(readFileSync(join(mapDir, `camp-${kind}@3x.png`)));
  const k = art.width / 174;
  const a = { cx: 86 * k, cy: 143 * k, rx: 88 * k, ry: 28 * k, pad: [LAIR_PAD * 3, LAIR_PAD * 3], front: true, anchor: 'bottom' };
  const g = glow(art, a, [RED, RED_CORE]);
  for (const scale of [1, 2, 3]) {
    const suffix = scale === 1 ? '' : `@${scale}x`;
    writeFileSync(join(mapDir, `camp-${kind}-glow${suffix}.png`), writePng(resize(g, (dp + 2 * LAIR_PAD) * scale, (dp + LAIR_PAD) * scale)));
  }
  if (preview) {
    const shown = overAt(g, art, LAIR_PAD * 3, 0);
    const bg = draw(shown.width, shown.height, (x, y) => [...TEXTURES['land-meadow']((x % TEX) / TEX, (y % TEX) / TEX)]);
    writeFileSync(join(root, '..', '.preview', `camp-${kind}.png`), writePng(overAt(bg, shown, 0, 0)));
  }
}
// The tag under a detour chest: a dark brown pill with a gold rim, CACHE_TAG dp, at 1x, 2x and 3x
// (map-layers.tsx draws the time over it).
const CACHE_TAG = { w: 64, h: 22 };
for (const scale of [1, 2, 3]) {
  const w = CACHE_TAG.w * scale;
  const h = CACHE_TAG.h * scale;
  const r = h / 2;
  const rim = 1.6 * scale;
  const tag = draw(w, h, (x, y) => {
    const px = x + 0.5;
    const py = y + 0.5;
    // Distance outside the pill's edge (negative inside).
    const cx = Math.max(r, Math.min(w - r, px));
    const d = Math.hypot(px - cx, py - r) - (r - 0.5);
    const cover = clamp01(0.5 - d);
    if (!cover) return [0, 0, 0, 0];
    const t = py / h;
    const fill = mix([78, 57, 38], [40, 28, 19], t);
    const gold = mix([255, 226, 140], [184, 137, 46], t);
    const k = smoothstep(-rim - 0.8, -rim + 0.4, d);
    return [...mix(fill, gold, k), cover];
  });
  const suffix = scale === 1 ? '' : `@${scale}x`;
  writeFileSync(join(mapDir, `cache-tag${suffix}.png`), writePng(tag));
}
console.log('ok');
