// Paints the art of My look (docs/my-look.md): the banner in every kingdom color, the emblems on it,
// and the flags on captured mines. The emblems are cut from the paintings in UI Assets/ (the lion and
// the crown from the Lionguard's shield, the stallion from the Paladin's horse, …) and all turned to
// the same gold, so they read as one set of heraldry. Run from mobile/:
//   node scripts/generate-look-art.mjs                      (all of it)
//   node scripts/generate-look-art.mjs banner emblem flag   (only these kinds)
//   assets/look/banner-<color>.png   the banner beside a castle, in each kingdom color
//   assets/look/emblem-<emblem>.png  what's on it, on the same canvas
//   assets/map/<mine>-<1-3>-flag.png and assets/map/flags/<mine>-<1-3>-<color>.png  a flag with the
//     mine's resource, on the canvas of the mine's glow (scripts/map-glow.mjs)
// Add --preview to also write sheets of them to ../.preview/ for a look.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { EMBLEMS, LOOK_COLORS } from '../src/lib/look.ts';
import { root, source, write } from './art-io.mjs';
import { ART, canvasOf } from './map-glow.mjs';
import { blank, enlarge, inPolygon, over, readPng, resize, trim, writePng } from './png.mjs';

const mapDir = join(root, 'assets', 'map');
const lookDir = join(root, 'assets', 'look');
const args = process.argv.slice(2);
const preview = args.includes('--preview');
const kinds = args.filter((a) => !a.startsWith('--'));
const wanted = (kind) => kinds.length === 0 || kinds.includes(kind);
mkdirSync(lookDir, { recursive: true });
mkdirSync(join(mapDir, 'flags'), { recursive: true });

const clamp01 = (t) => Math.max(0, Math.min(1, t));
const smoothstep = (a, b, t) => {
  const x = clamp01((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const at = (img, x, y) => (y * img.width + x) * 4;

/** Gold from its shadows (0) to its highlights (1), as in the paintings. */
const GOLD_STEPS = [[0, [58, 30, 8]], [0.28, [138, 84, 22]], [0.55, [214, 152, 50]], [0.78, [246, 202, 98]], [1, [255, 243, 200]]];
function gold(t) {
  const x = clamp01(t);
  const i = Math.max(1, GOLD_STEPS.findIndex(([s]) => s >= x));
  const [[a, from], [b, to]] = [GOLD_STEPS[i - 1], GOLD_STEPS[i]];
  return mix(from, to, (x - a) / (b - a));
}
const lightness = (r, g, b) => (0.3 * r + 0.59 * g + 0.11 * b) / 255;

// ---------------------------------------------------------------------------
// Emblems
// ---------------------------------------------------------------------------

/** A part of a painting with its own alpha from cover(r, g, b) (0..1), inside `keep`. */
function part(img, [x0, y0, x1, y1], cover, keep = () => true) {
  const out = blank(x1 - x0, y1 - y0);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (x < 0 || y < 0 || x >= img.width || y >= img.height || !keep(x, y)) continue;
      const s = at(img, x, y);
      const [r, g, b] = [img.data[s], img.data[s + 1], img.data[s + 2]];
      out.data.set([r, g, b, Math.round(255 * clamp01(cover(r, g, b)) * (img.data[s + 3] / 255))], at(out, x - x0, y - y0));
    }
  }
  return out;
}

/** Only what hangs together with the piece's biggest spot: no leaves of a wreath beside a lion. */
function biggest(img) {
  const { width: w, height: h } = img;
  const seen = new Uint8Array(w * h);
  let best = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || img.data[start * 4 + 3] < 90) continue;
    const area = [start];
    seen[start] = 1;
    for (let i = 0; i < area.length; i++) {
      const p = area[i];
      const x = p % w;
      for (const [q, ok] of [[p - 1, x > 0], [p + 1, x < w - 1], [p - w, p >= w], [p + w, p < w * (h - 1)]]) {
        if (ok && !seen[q] && img.data[q * 4 + 3] >= 90) {
          seen[q] = 1;
          area.push(q);
        }
      }
    }
    if (area.length > best.length) best = area;
  }
  const near = new Uint8Array(w * h);
  for (const p of best) {
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const [x, y] = [(p % w) + i, Math.floor(p / w) + j];
      if (x >= 0 && y >= 0 && x < w && y < h) near[y * w + x] = 1;
    }
  }
  const out = { ...img, data: Buffer.from(img.data) };
  for (let p = 0; p < w * h; p++) if (!near[p]) out.data[p * 4 + 3] = 0;
  return out;
}

/** Turns a piece to gold by its light: `dark` and `light` are the lightness that become its darkest and brightest. */
function toGold(img, dark, light) {
  const out = { ...img, data: Buffer.from(img.data) };
  for (let i = 0; i < out.data.length; i += 4) {
    if (!out.data[i + 3]) continue;
    const l = lightness(img.data[i], img.data[i + 1], img.data[i + 2]);
    const c = gold((l - dark) / (light - dark));
    for (let k = 0; k < 3; k++) out.data[i + k] = Math.round(c[k]);
  }
  return out;
}

function mirrored(img) {
  const out = blank(img.width, img.height);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) img.data.copy(out.data, at(out, img.width - 1 - x, y), at(img, x, y), at(img, x, y) + 4);
  return out;
}

/** A piece scaled by k, up or down. */
function scaled(img, k) {
  const [w, h] = [Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k))];
  if (k <= 1) return resize(img, w, h);
  // Lanczos in premultiplied alpha, so no dark fringe creeps in from the clear pixels.
  const pre = { ...img, data: Buffer.from(img.data) };
  for (let i = 0; i < pre.data.length; i += 4) for (let c = 0; c < 3; c++) pre.data[i + c] = Math.round((pre.data[i + c] * pre.data[i + 3]) / 255);
  const big = enlarge(pre, w, h);
  for (let i = 0; i < big.data.length; i += 4) {
    const a = big.data[i + 3];
    for (let c = 0; c < 3; c++) big.data[i + c] = a ? Math.min(255, Math.round((big.data[i + c] * 255) / a)) : 0;
  }
  return big;
}

/** Turned clockwise by degrees, on a canvas large enough for it. */
function turned(img, degrees) {
  const a = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const w = Math.ceil(Math.abs(img.width * c) + Math.abs(img.height * s));
  const h = Math.ceil(Math.abs(img.width * s) + Math.abs(img.height * c));
  const out = blank(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [dx, dy] = [x + 0.5 - w / 2, y + 0.5 - h / 2];
      const u = dx * c + dy * s + img.width / 2 - 0.5;
      const v = -dx * s + dy * c + img.height / 2 - 0.5;
      const [x0, y0] = [Math.floor(u), Math.floor(v)];
      const sum = [0, 0, 0, 0];
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const [xx, yy] = [x0 + i, y0 + j];
        if (xx < 0 || yy < 0 || xx >= img.width || yy >= img.height) continue;
        const o = at(img, xx, yy);
        const k = (i ? u - x0 : 1 - u + x0) * (j ? v - y0 : 1 - v + y0) * (img.data[o + 3] / 255);
        for (let q = 0; q < 3; q++) sum[q] += img.data[o + q] * k;
        sum[3] += k;
      }
      if (sum[3] > 0) out.data.set([...[0, 1, 2].map((q) => Math.round(sum[q] / sum[3])), Math.round(255 * Math.min(1, sum[3]))], at(out, x, y));
    }
  }
  return out;
}

/** Pieces laid over each other, each [image, left, top], on a canvas of w × h. */
function laid(w, h, ...pieces) {
  let out = blank(w, h);
  for (const [img, x0, y0] of pieces) {
    const full = blank(w, h);
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
      const [xx, yy] = [Math.round(x + x0), Math.round(y + y0)];
      if (xx >= 0 && yy >= 0 && xx < w && yy < h) img.data.copy(full.data, at(full, xx, yy), at(img, x, y), at(img, x, y) + 4);
    }
    out = over(out, full);
  }
  return out;
}

/** Gold on blue cloth: red well over blue. */
const onBlue = (r, g, b) => smoothstep(4, 52, r - b);
/** Anything that isn't the black behind a painting. */
const onBlack = (r, g, b) => smoothstep(16, 40, Math.max(r, g, b));
const icon = (dir, name) => trim(readPng(readFileSync(join(root, 'assets', dir, `${name}@3x.png`))));

/** Each emblem as a gold piece, at the paintings' size. */
const PIECES = {
  crown: () => biggest(part(source('pikeman tier 3.png'), [98, 515, 226, 628], onBlue)),
  lion: () => biggest(part(source('pikeman tier 3.png'), [76, 632, 304, 900], onBlue, inPolygon([[76, 660], [150, 632], [250, 636], [262, 668], [304, 664], [304, 740], [276, 790], [262, 806], [252, 900], [170, 900], [108, 868], [112, 790], [76, 760]]))),
  sword: () => icon('ui', 'icon-swords'),
  tower: () => icon('ui', 'icon-castle'),
  helm: () => toGold(icon('ui', 'tab-army'), 0.12, 0.86),
  stallion: () => {
    const keep = inPolygon([[690, 600], [706, 470], [724, 380], [752, 310], [800, 262], [868, 252], [884, 222], [912, 226], [934, 270], [962, 238], [984, 244], [980, 300], [1004, 350], [1010, 430], [1024, 480], [1016, 540], [966, 548], [930, 516], [912, 560], [920, 612], [880, 640], [800, 636], [740, 612]]);
    return toGold(biggest(part(source('Knight tier 3.png'), [688, 220, 1026, 640], onBlack, keep)), 0.1, 0.9);
  },
  lily: () => biggest(part(source('angel tier 3.png'), [570, 762, 638, 850], onBlue)),
  wings: () => {
    const keep = inPolygon([[30, 610], [60, 380], [130, 220], [250, 150], [330, 140], [364, 170], [350, 230], [346, 300], [366, 350], [352, 420], [330, 480], [306, 520], [310, 640], [288, 740], [290, 850], [270, 950], [246, 1216], [130, 1010], [40, 800]]);
    const wing = toGold(biggest(part(source('angel tier 3.png'), [30, 138, 368, 1218], onBlack, keep)), 0.25, 0.98);
    const open = trim(turned(wing, 24));
    const w = open.width * 2 - 118;
    return laid(w, open.height, [open, 0, 0], [mirrored(open), w - open.width, 0]);
  },
  star: () => biggest(part(source('Example - deed earned.png'), [556, 934, 666, 1050], (red, g, b) => smoothstep(0.3, 0.48, lightness(red, g, b)))),
  halberd: () => {
    const keep = inPolygon([[1000, 0], [1030, 0], [1030, 100], [1086, 160], [1086, 270], [1010, 440], [944, 504], [952, 440], [930, 420], [900, 470], [880, 560], [850, 556], [884, 390], [880, 290], [790, 280], [800, 180], [860, 130], [920, 140], [950, 80]]);
    const one = turned(toGold(biggest(part(source('pikeman tier 3.png'), [788, 0, 1086, 560], onBlack, keep)), 0.08, 0.85), 14);
    const other = mirrored(one);
    const w = Math.round(one.width * 1.3);
    return laid(w, one.height, [other, 0, 0], [one, w - one.width, 0]);
  },
  flame: () => toGold(biggest(part(source('mage tier 2.png'), [740, 0, 1086, 372], onBlack)), 0.06, 0.82),
  sneaker: () => {
    // The running shoe of the app's icon with a wing of the Archangel at its heel.
    const shoe = readPng(readFileSync(join(root, 'assets', 'hud', 'running-shoe@3x.png')));
    const heel = Math.round(shoe.width * 0.252);
    const own = biggest(part(shoe, [heel, 0, shoe.width, shoe.height], () => 1));
    const big = scaled(trim(toGold(own, 0.08, 0.96)), 2.4);
    const keep = inPolygon([[30, 610], [60, 380], [130, 220], [250, 150], [330, 140], [364, 170], [350, 230], [346, 300], [366, 350], [330, 480], [306, 520], [200, 640]]);
    const wing = trim(turned(toGold(biggest(part(source('angel tier 3.png'), [30, 138, 368, 640], onBlack, keep)), 0.25, 0.98), 38));
    const small = scaled(wing, 0.62);
    return laid(big.width + 90, big.height + 130, [big, 90, 130], [small, 0, 0]);
  },
};
for (const id of Object.keys(EMBLEMS)) if (!PIECES[id]) throw new Error('No emblem drawn for ' + id);

/** The banner's canvas in dp (BANNER in components/banner-art.ts), and the box an emblem fits on its cloth. */
const BANNER = { w: 48, h: 84 };
const BOX = { x: 24, y: 36.5, w: 29, h: 33 };
/** Art is made this much larger and written at 1x to 3x. */
const K = 6;
const INK = [18, 10, 6];

/** A piece in its place on the banner's canvas, with a dark line around it and a soft shadow under it. */
function emblem(piece) {
  const cut = trim(piece, { pad: 0, min: 60 });
  const k = Math.min((BOX.w * K) / cut.width, (BOX.h * K) / cut.height);
  const img = scaled(cut, k);
  const [w, h] = [BANNER.w * K, BANNER.h * K];
  const placed = laid(w, h, [img, BOX.x * K - img.width / 2, BOX.y * K - img.height / 2]);
  const solid = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : placed.data[at(placed, x, y) + 3] / 255);
  const under = blank(w, h);
  const LINE = 0.75 * K;
  const steps = Array.from({ length: 16 }, (_, i) => [Math.round(LINE * Math.cos((i * Math.PI) / 8)), Math.round(LINE * Math.sin((i * Math.PI) / 8))]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let line = 0;
      for (const [i, j] of steps) line = Math.max(line, solid(x + i, y + j));
      let shade = 0;
      for (const [i, j] of steps) shade += solid(x - 5 + i * 1.6 | 0, y - 9 + j * 1.6 | 0) / 16;
      const a = Math.max(line * 0.85, shade * 0.5);
      if (a > 0) under.data.set([...INK, Math.round(255 * a)], at(under, x, y));
    }
  }
  return over(under, placed);
}

// ---------------------------------------------------------------------------
// Cloth
// ---------------------------------------------------------------------------

/**
 * A hanging banner of `cloth`, as a function of a point in its own units: from its middle (x, -0.5 to
 * 0.5 of its width) and its top (y, 0 down to `drop` at its sides and `drop + point` in the middle).
 * Returns a color, or null outside. Quilted cloth with folds, a braided gold edge and a dark seam.
 */
function clothAt(cloth, { drop, point, edge }) {
  const dark = cloth.map((v) => v * 0.42);
  const light = mix(cloth, [255, 255, 255], 0.2);
  /** How far inside the outline a point is; the lower edge comes to a point. */
  const slope = Math.hypot(point, 0.5) / 0.5;
  const depthOf = (x, y) => Math.min(0.5 - Math.abs(x), y, (drop + point * (1 - Math.abs(x) / 0.5) - y) / slope);
  return (x, y0) => {
    // The cloth hangs in folds, so its lower edge waves a little.
    const y = y0 + 0.012 * Math.sin(x * 15) * (y0 / drop);
    const d = depthOf(x, y);
    if (d < 0) return null;
    const deep = clamp01(y / drop);
    const fold = 0.5 * Math.sin(x * 13 + 0.7 + 0.5 * Math.sin(y * 2.2)) + 0.22 * Math.sin(x * 27 + y * 1.6);
    const light0 = fold * (0.35 + 0.65 * deep) - x * 0.35;
    if (d < edge) {
      // Braid: rounded across, with slanting strands along it.
      const across = Math.sin((d / edge) * Math.PI);
      const along = d === 0.5 - Math.abs(x) ? y : x;
      const strand = 0.5 + 0.5 * Math.sin((along + d * 0.9 * Math.sign(x || 1)) * 62);
      return gold(0.2 + 0.42 * across + 0.16 * strand + 0.2 * light0);
    }
    const seam = smoothstep(edge, edge * 1.7, d);
    // Quilting: a diamond grid pressed into the cloth, a lit line beside a dark one.
    const g = 7.5;
    const [p, q] = [(x + y * 0.78) * g, (x - y * 0.78) * g];
    const near = (v) => Math.abs(v - Math.round(v));
    const line = Math.min(near(p), near(q));
    const side = near(p) < near(q) ? Math.sign(p - Math.round(p)) : Math.sign(q - Math.round(q));
    const quilt = (1 - smoothstep(0.03, 0.16, line)) * (side > 0 ? 0.13 : -0.3);
    const puff = 0.16 * (Math.min(near(p), near(q)) - 0.2);
    // Lighter behind the emblem, darker toward the edges and the bottom.
    const heart = 0.3 * Math.exp(-((x / 0.34) ** 2 + ((y - drop * 0.42) / 0.42) ** 2));
    const l = 0.5 * light0 + quilt + puff + heart - 0.16 * deep;
    const c = l > 0 ? mix(cloth, light, clamp01(l * 1.7)) : mix(cloth, dark, clamp01(-l * 1.7));
    return mix(dark, c, 0.35 + 0.65 * seam);
  };
}

/** Rounded gold rod or wood: 0 to 1 across it. */
const round = (t) => 0.22 + 0.66 * Math.sin(clamp01(t) * Math.PI) * (1 - 0.35 * t);
const wood = (t) => mix([44, 26, 14], [156, 104, 58], Math.sin(clamp01(t) * Math.PI) * (1.05 - 0.4 * t));

/** Everything of a banner around its cloth, in units of the cloth's width, from its top middle: pole, bar, tip and tassels. */
function fittings({ pole, poleX = 0, drop, point, bar = 0.56 }) {
  const ball = (cx, cy, r) => (x, y) => {
    const m = Math.hypot(x - cx, y - cy) / r;
    return m <= 1 ? gold(0.95 - 0.6 * Math.hypot(x - cx + r * 0.35, y - cy + r * 0.4) / r) : null;
  };
  /** A leaf-shaped spear tip with a ridge. */
  const tip = (x, y) => {
    const t = (y + 0.44) / 0.27;
    if (t < 0 || t > 1) return null;
    const half = 0.075 * Math.sin(Math.min(1, t * 1.12 + 0.02) * Math.PI) ** 0.8;
    const dx = x - poleX;
    return Math.abs(dx) <= half ? gold(dx < 0 ? 0.92 - 0.2 * t : 0.5 - 0.12 * t) : null;
  };
  const tassel = (cx, cy, s) => (x, y) => {
    const [u, v] = [(x - cx) / s, (y - cy) / s];
    if (v < 0 || v > 1) return null;
    if (v < 0.24) return Math.hypot(u, v - 0.12) < 0.15 ? gold(0.85 - Math.abs(u) * 2 - v) : null;
    const half = 0.1 + 0.12 * ((v - 0.24) / 0.76);
    return Math.abs(u) <= half ? gold(0.52 + 0.28 * Math.sin(u * 70) - 0.25 * v - u) : null;
  };
  const front = [tip, ball(poleX, -0.13, 0.065), ball(-bar, -0.045, 0.062), ball(bar, -0.045, 0.062), tassel(-0.46, drop - 0.03, 0.27), tassel(0.46, drop - 0.03, 0.27), tassel(0, drop + point - 0.04, 0.3)];
  return {
    front: (x, y) => {
      for (const f of front) {
        const c = f(x, y);
        if (c) return c;
      }
      return y > -0.09 && y < 0.005 && Math.abs(x) < bar ? gold(round((y + 0.09) / 0.095) + 0.08 * Math.sin(x * 60)) : null;
    },
    back: (x, y) => (Math.abs(x - poleX) < 0.042 && y > -0.18 && y < pole ? wood((x - poleX + 0.042) / 0.084) : null),
  };
}

/** Draws fn(x, y) → color or null on w × h pixels, antialiased. */
function drawn(w, h, fn, S = 3) {
  const out = blank(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0];
      let n = 0;
      for (let s = 0; s < S * S; s++) {
        const c = fn(x + ((s % S) + 0.5) / S, y + (Math.floor(s / S) + 0.5) / S);
        if (!c) continue;
        for (let k = 0; k < 3; k++) sum[k] += c[k];
        n++;
      }
      if (n) out.data.set([...sum.map((v) => Math.round(Math.max(0, Math.min(255, v / n)))), Math.round((255 * n) / (S * S))], at(out, x, y));
    }
  }
  return out;
}

/** A dark line around a picture, so it stands off whatever is behind it. */
function outlined(img, r) {
  const under = blank(img.width, img.height);
  const steps = Array.from({ length: 12 }, (_, i) => [Math.round(r * Math.cos((i * Math.PI) / 6)), Math.round(r * Math.sin((i * Math.PI) / 6))]);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      let a = 0;
      for (const [i, j] of steps) if (x + i >= 0 && y + j >= 0 && x + i < img.width && y + j < img.height) a = Math.max(a, img.data[at(img, x + i, y + j) + 3]);
      if (a) under.data.set([...INK, Math.round(a * 0.8)], at(under, x, y));
    }
  }
  return over(under, img);
}

/** The banner beside a castle. */
function banner(cloth) {
  const W = 38;
  const top = 17.5;
  const shape = { drop: 1.02, point: 0.2, edge: 0.062 };
  const field = clothAt(cloth, shape);
  const { front, back } = fittings({ ...shape, pole: (BANNER.h - 1 - top) / W });
  const s = 4;
  return outlined(
    drawn(BANNER.w * s, BANNER.h * s, (px, py) => {
      const [x, y] = [(px / s - 24) / W, (py / s - top) / W];
      return front(x, y) ?? field(x, y) ?? back(x, y);
    }),
    0.6 * s,
  );
}

/** The flag for a captured mine: a pole at the base's right, the same cloth, and the resource on it. */
function flag(art, a, resource, cloth) {
  const c = canvasOf(art, a);
  const poleX = a.cx + c.ox + a.rx * 0.8;
  const poleBottom = a.cy + c.oy - a.ry * 0.1;
  const W = Math.round(art.width * 0.25);
  const top = c.oy + 0.44 * W - 38;
  const midX = poleX - W * 0.5;
  const shape = { drop: 1.0, point: 0.2, edge: 0.075 };
  const field = clothAt(cloth, shape);
  const { front, back } = fittings({ ...shape, pole: (poleBottom - top) / W, poleX: 0.5, bar: 0.54 });
  let img = drawn(c.width, c.height, (px, py) => {
    const [x, y] = [(px - midX) / W, (py - top) / W];
    if (x < -0.8 || x > 0.8) return null;
    return front(x, y) ?? field(x, y) ?? back(x, y);
  });
  const size = Math.round(W * 0.74);
  img = over(img, laid(c.width, c.height, [resize(resource, size, size), midX - size / 2, top + W * 0.5 - size / 2]));
  return outlined(img, 1.2);
}

// ---------------------------------------------------------------------------

const sheet = (images, w, h, cols, bg) => {
  const out = blank(w * cols, h * Math.ceil(images.length / cols));
  for (let i = 0; i < out.data.length; i += 4) out.data.set([...bg, 255], i);
  images.forEach((img, i) => {
    const full = blank(out.width, out.height);
    for (let y = 0; y < Math.min(h, img.height); y++) img.data.copy(full.data, at(full, (i % cols) * w, Math.floor(i / cols) * h + y), at(img, 0, y), at(img, 0, y) + Math.min(w, img.width) * 4);
    over(out, full).data.copy(out.data);
  });
  return out;
};
const show = (name, img) => {
  mkdirSync(join(root, '..', '.preview'), { recursive: true });
  writeFileSync(join(root, '..', '.preview', name), writePng(img));
};
const MEADOW = [96, 128, 70];

const emblems = {};
if (wanted('emblem')) {
  for (const id of Object.keys(EMBLEMS)) {
    emblems[id] = emblem(PIECES[id]());
    write(lookDir, 'emblem-' + id, emblems[id], BANNER.w, BANNER.h);
  }
}
if (wanted('banner')) {
  for (const [id, color] of Object.entries(LOOK_COLORS)) write(lookDir, 'banner-' + id, banner(rgb(color.cloth)), BANNER.w, BANNER.h);
}
if (preview) {
  const read = (name) => readPng(readFileSync(join(lookDir, name + '@3x.png')));
  const colors = Object.keys(LOOK_COLORS);
  show('banners.png', sheet(Object.keys(EMBLEMS).map((e, i) => over(read('banner-' + colors[i % colors.length]), read('emblem-' + e))), 150, 256, 6, MEADOW));
}
if (wanted('flag')) {
  const shown = [];
  for (const [name, a] of Object.entries(ART)) {
    if (!a.resource) continue;
    const art = readPng(readFileSync(join(mapDir, `${name}.png`)));
    const resource = readPng(readFileSync(join(root, 'assets', 'ui', `resource-${a.resource}@3x.png`)));
    for (const [id, color] of Object.entries(LOOK_COLORS)) {
      const img = flag(art, a, resource, rgb(color.cloth));
      writeFileSync(id === 'gold' ? join(mapDir, `${name}-flag.png`) : join(mapDir, 'flags', `${name}-${id}.png`), writePng(img));
      if (preview && id === ['gold', 'coral', 'teal'][shown.length % 3]) {
        const c = canvasOf(art, a);
        shown.push(over(laid(c.width, c.height, [art, c.ox, c.oy]), img));
      }
    }
  }
  if (preview) show('mine-flags.png', sheet(shown, 310, 330, 3, MEADOW));
}
console.log('ok');
