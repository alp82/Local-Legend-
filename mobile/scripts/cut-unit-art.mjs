// Cuts the units' paintings (UI Assets/, 1086 × 1448, one per unit and tier) for the app, into
// assets/units/ (docs/art.md, "Unit art"). Run from mobile/ after changing them:
//   node scripts/cut-unit-art.mjs                          (all of them: several minutes)
//   node scripts/cut-unit-art.mjs pikeman-3 archer-3 …     (only these)
// Each crop of the figure stands over the sky and castles of the kingdom painting, so every unit
// looks the same everywhere. Tier 1 is <unit>-*, tier 2 is <unit>-2-*, tier 3 is <unit>-3-*:
//   portrait: the unit screen's gold frame, filled edge to edge behind its laurels and shield;
//   thumb: the square in a building's "Trained here" rows;
//   card: the Army tab's card;
//   crest: the shield beside the unit's name, with its weapon or mount cut from its painting.
// And assets/kingdom/screens/unit-frame: the unit screen's portrait frame, clear inside, drawn
// over the portrait.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { root, source, write, writePicture } from './art-io.mjs';
import { blank, cover, crop, dim, inPolygon, over, paint, resize } from './png.mjs';

const dir = join(root, 'assets', 'units');
mkdirSync(dir, { recursive: true });

const clamp01 = (t) => Math.max(0, Math.min(1, t));
const smoothstep = (a, b, t) => {
  const x = clamp01((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);

/** Like crop, but the box may reach past the image, which is clear there. */
function frame(img, x0, y0, w, h) {
  const out = blank(w, h);
  const left = Math.max(0, x0);
  const right = Math.min(img.width, x0 + w);
  for (let y = Math.max(0, y0); y < Math.min(img.height, y0 + h); y++) {
    img.data.copy(out.data, ((y - y0) * w + left - x0) * 4, (y * img.width + left) * 4, (y * img.width + right) * 4);
  }
  return out;
}

/**
 * Where the black behind a painting is: every black area on its border, and every gap inside the
 * figure of more than `gap` pixels, which is big enough not to be shading.
 */
function blackBehind({ width: w, height: h, data }, gap) {
  const dark = (p) => Math.max(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]) < 14;
  const seen = new Uint8Array(w * h);
  const clear = new Uint8Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !dark(start)) continue;
    const area = [start];
    seen[start] = 1;
    let border = false;
    for (let i = 0; i < area.length; i++) {
      const p = area[i];
      const x = p % w;
      const y = (p - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      for (const [q, ok] of [[p - 1, x > 0], [p + 1, x < w - 1], [p - w, y > 0], [p + w, y < h - 1]]) {
        if (ok && !seen[q] && dark(q)) {
          seen[q] = 1;
          area.push(q);
        }
      }
    }
    if (border || area.length > gap) for (const p of area) clear[p] = 1;
  }
  return clear;
}

/** How solid the painting is at a pixel: one pixel in from the cut, half clear the next, so no fringe is left. */
function edgeAlpha(clear, w, h, x, y) {
  if (clear[y * w + x]) return 0;
  let near = 3;
  for (let j = -2; j <= 2; j++) {
    for (let i = -2; i <= 2; i++) {
      const xx = x + i;
      const yy = y + j;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && clear[yy * w + xx]) near = Math.min(near, Math.hypot(i, j));
    }
  }
  return Math.round(255 * clamp01((near - 1) / 1.2));
}

/** A painting that came on black, cut out of it. */
function cutBlack(img) {
  const { width: w, height: h } = img;
  const data = Buffer.from(img.data);
  const clear = blackBehind(img, 600);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[(y * w + x) * 4 + 3] = edgeAlpha(clear, w, h, x, y);
  return { width: w, height: h, data };
}

/**
 * The tier 2 Angel came on black, with a ragged white and yellow edge where the light of its
 * staff was cut off. This clears the black (and the gaps it shows through), softens the edge,
 * and paints the light back as a soft round glow.
 */
function cleanAngel(img) {
  const { width: w, height: h, data } = img;
  const clear = blackBehind(img, 220);
  // The staff's light: the area around its ring, up and right of the wing, less the ring's spikes.
  const cx = 853;
  const cy = 167;
  const RING = 89;
  const spikes = [
    [[853, 15], [858, 36], [867, 55], [881, 79], [825, 79], [839, 55], [848, 36]],
    [[994, 168], [973, 160], [957, 150], [947, 144], [925, 152], [925, 186], [947, 192], [957, 183], [973, 175]],
  ].map(inPolygon);
  const inLight = (x, y) => {
    const deg = (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
    return Math.hypot(x - cx, y - cy) > RING && deg > -133 && deg < 49 && !spikes.some((f) => f(x, y));
  };
  const out = Buffer.from(data);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (x > 690 && y < 330 && inLight(x, y)) {
        const r = Math.hypot(x - cx, y - cy);
        const ray = 0.5 + 0.5 * Math.cos(Math.atan2(y - cy, x - cx) * 16);
        const a = Math.exp(-(((r - RING) / (26 + 14 * ray)) ** 2)) * 0.85;
        out.set([...mix([255, 214, 120], [255, 244, 206], a).map(Math.round), Math.round(a * 255)], p * 4);
        continue;
      }
      out[p * 4 + 3] = edgeAlpha(clear, w, h, x, y);
    }
  }
  return { width: w, height: h, data: out };
}

// Boxes are [x, y, w, h] in the painting, chosen by eye: as much of the figure as fills the frame
// (portrait), head to waist (card), or head and shoulders (thumb).
const UNITS = {
  pikeman: { file: 'Unit - Pikeman.png', portrait: [-6, -24, 1100, 1430], thumb: [250, 80, 580, 580], card: [0, 0, 1086, 804] },
  archer: { file: 'Unit - Archer.png', portrait: [105, -24, 900, 1170], thumb: [290, 0, 400, 400], card: [60, 0, 980, 725] },
  knight: { file: 'Unit - Knight.png', portrait: [20, -24, 1050, 1365], thumb: [300, 30, 400, 400], card: [0, 0, 1086, 804] },
  battlemage: { file: 'Unit - Battlemage.png', portrait: [70, -24, 940, 1222], thumb: [340, 10, 400, 400], card: [80, 0, 960, 711] },
  angel: { file: 'Unit - Angel.png', portrait: [0, -24, 1086, 1412], thumb: [360, 100, 440, 440], card: [0, 40, 1086, 804] },
  'pikeman-2': { file: 'pikeman tier 2.png', portrait: [20, -24, 1060, 1378], thumb: [270, 10, 440, 440], card: [0, 0, 1086, 804] },
  'archer-2': { file: 'archer tier 2.png', portrait: [125, -24, 900, 1170], thumb: [240, 0, 440, 440], card: [60, 0, 980, 725] },
  'knight-2': { file: 'Knight tier 2.png', portrait: [20, -24, 1050, 1365], thumb: [270, 0, 420, 420], card: [0, 0, 1086, 804] },
  'battlemage-2': { file: 'mage tier 2.png', portrait: [60, -24, 960, 1248], thumb: [330, 0, 420, 420], card: [80, 0, 960, 711] },
  'angel-2': { file: 'angel tier 2.png', prepare: cleanAngel, portrait: [0, -24, 1086, 1412], thumb: [340, 60, 440, 440], card: [0, 0, 1086, 804] },
  'pikeman-3': { file: 'pikeman tier 3.png', portrait: [0, -24, 1086, 1412], thumb: [240, 10, 460, 460], card: [0, 0, 1086, 804] },
  'archer-3': { file: 'archer tier 3.png', prepare: cutBlack, portrait: [110, -24, 920, 1196], thumb: [250, 0, 440, 440], card: [60, 0, 980, 725] },
  'knight-3': { file: 'Knight tier 3.png', prepare: cutBlack, portrait: [0, -24, 1086, 1412], thumb: [310, 20, 440, 440], card: [0, 0, 1086, 804] },
  'battlemage-3': { file: 'mage tier 3.png', prepare: cutBlack, portrait: [100, -24, 986, 1282], thumb: [270, 40, 440, 440], card: [20, 0, 1066, 788] },
  'angel-3': { file: 'angel tier 3.png', prepare: cutBlack, portrait: [0, -24, 1086, 1412], thumb: [320, 40, 460, 460], card: [0, 0, 1086, 804] },
};
/** Sizes in dp at 1x. The portrait's is the frame's opening, 320 × 416 template px. */
const SIZES = { portrait: [160, 208], thumb: [74, 74], card: [180, 133] };
const CARD_BRIGHTNESS = 1.12;

/** Light behind the figure, and shade toward the frame, so the portrait has depth. */
function lightBackdrop(img) {
  const out = Buffer.from(img.data);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const d = Math.hypot((x / img.width - 0.5) / 0.75, (y / img.height - 0.36) / 0.8);
      const k = 1.08 - 0.55 * smoothstep(0.25, 1, d);
      const o = (y * img.width + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = Math.min(255, Math.round(out[o + c] * k));
    }
  }
  return { ...img, data: out };
}

const only = process.argv.slice(2);
const wanted = (unit) => only.length === 0 || only.includes(unit);

const figures = {};
const sky = crop(source('Inside castle view - clean.png'), 0, 0, 941, 520);
for (const [unit, def] of Object.entries(UNITS)) {
  if (!wanted(unit)) continue;
  figures[unit] = def.prepare ? def.prepare(source(def.file)) : source(def.file);
  for (const [kind, [w1, h1]] of Object.entries(SIZES)) {
    const [w, h] = [w1 * 3, h1 * 3];
    const back = kind === 'portrait' ? lightBackdrop(cover(sky, w, h)) : dim(cover(sky, w, h), 0.78);
    let image = over(back, resize(frame(figures[unit], ...def[kind]), w, h));
    // The Army tab's cards sit small on dark navy, so their pictures are 12% brighter.
    if (kind === 'card') {
      const lit = Buffer.from(image.data);
      for (let i = 0; i < lit.length; i += 4) for (let c = 0; c < 3; c++) lit[i + c] = Math.min(255, Math.round(lit[i + c] * CARD_BRIGHTNESS));
      image = { ...image, data: lit };
    }
    await writePicture(dir, `${unit}-${kind}`, image, w1, h1);
  }
  console.log(`units/${unit}: portrait, thumb, card`);
}

// ---------------------------------------------------------------------------
// Crests
// ---------------------------------------------------------------------------

const CREST = [300, 360];
const CREST_DP = [50, 60];

/** The color and alpha at a point of an image, between pixels, in premultiplied alpha. */
function sample(img, x, y) {
  const x0 = Math.floor(x - 0.5);
  const y0 = Math.floor(y - 0.5);
  const fx = x - 0.5 - x0;
  const fy = y - 0.5 - y0;
  const sum = [0, 0, 0, 0];
  for (const [i, j, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
    const xx = x0 + i;
    const yy = y0 + j;
    if (xx < 0 || yy < 0 || xx >= img.width || yy >= img.height) continue;
    const o = (yy * img.width + xx) * 4;
    const a = (img.data[o + 3] / 255) * k;
    for (let c = 0; c < 3; c++) sum[c] += img.data[o + c] * a;
    sum[3] += a;
  }
  return sum;
}

/**
 * A layer of a crest: part of a painting, turned and scaled. `from` is the point of the painting
 * that lands on `to` in the crest, `scale` crest px per painting px, `turn` degrees clockwise.
 * `keep(x, y)` picks the part, in painting px. `mirror` folds the painting along the line across
 * it at `from` (before turning), drawing what is above it below too, leaving out `mirror` px at
 * the fold. `tilt` first straightens a painting that leans that many degrees; `wide` then widens it, and `bright` lights up dark steel.
 */
function layer(img, { from, to, scale, turn = 0, keep = () => true, mirror, tilt = 0, wide = 1, bright = 1 }) {
  const [W, H] = CREST;
  const out = blank(W, H);
  const S = 3;
  const a = (-turn * Math.PI) / 180;
  const b = (tilt * Math.PI) / 180;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const sum = [0, 0, 0, 0];
      for (let k = 0; k < S * S; k++) {
        const dx = (x + ((k % S) + 0.5) / S - to[0]) / scale;
        const dy = (y + (Math.floor(k / S) + 0.5) / S - to[1]) / scale;
        let u = dx * Math.cos(a) - dy * Math.sin(a);
        let v = dx * Math.sin(a) + dy * Math.cos(a);
        u /= wide;
        if (mirror !== undefined) v = -(Math.abs(v) + mirror);
        const px = from[0] + u * Math.cos(b) - v * Math.sin(b);
        const py = from[1] + u * Math.sin(b) + v * Math.cos(b);
        if (!keep(px, py)) continue;
        const s = sample(img, px, py);
        for (let c = 0; c < 4; c++) sum[c] += s[c];
      }
      const al = sum[3] / (S * S);
      if (al > 0) out.data.set([...[0, 1, 2].map((c) => Math.min(255, Math.round((sum[c] / sum[3]) * bright))), Math.round(Math.min(1, al) * 255)], (y * W + x) * 4);
    }
  }
  return out;
}

/** The shield's outline: a peak, two shoulders, and sides that curve in to a point. */
const OUTLINE = (() => {
  const right = [[150, 6], [186, 20], [232, 30], [288, 34]];
  for (let k = 0; k <= 30; k++) {
    const t = k / 30;
    // From the straight side down to the point.
    const p = [[288, 160], [288, 262], [214, 316], [150, 354]];
    const m = 1 - t;
    right.push([0, 1].map((i) => m ** 3 * p[0][i] + 3 * m * m * t * p[1][i] + 3 * m * t * t * p[2][i] + t ** 3 * p[3][i]));
  }
  return [...right, ...right.slice(1, -1).reverse().map(([x, y]) => [300 - x, y])];
})();
const inShield = inPolygon(OUTLINE);
/** How far inside the outline a point is, and the direction of the edge nearest to it. */
function depth(x, y) {
  let best = Infinity;
  let normal = [0, 0];
  for (let i = 0; i < OUTLINE.length; i++) {
    const [ax, ay] = OUTLINE[i];
    const [bx, by] = OUTLINE[(i + 1) % OUTLINE.length];
    const dx = bx - ax;
    const dy = by - ay;
    const t = clamp01(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
    const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
    if (d < best) {
      best = d;
      const l = Math.hypot(dx, dy);
      normal = [dy / l, -dx / l];
    }
  }
  return { d: inShield(x, y) ? best : -best, normal };
}
const RIM = 20;
const shield = { rim: blank(...CREST), field: blank(...CREST) };
for (let y = 0; y < CREST[1]; y++) {
  for (let x = 0; x < CREST[0]; x++) {
    const { d, normal } = depth(x + 0.5, y + 0.5);
    const o = (y * CREST[0] + x) * 4;
    // The field: the units' royal blue, lit from behind what's on it.
    const r = Math.hypot((x - 150) / 150, (y - 150) / 190);
    const blue = mix([74, 132, 226], [13, 30, 74], smoothstep(0, 1, r));
    const shade = 0.55 + 0.45 * smoothstep(RIM - 2, RIM + 16, d);
    shield.field.data.set([...blue.map((c) => Math.round(c * shade)), Math.round(255 * clamp01(d - RIM + 3))], o);
    // The rim: beveled gold, light from the top left, with a dark line either side.
    if (d > -1 && d < RIM + 1) {
      const outer = d < RIM / 2;
      const light = (normal[0] * -0.5 + normal[1] * -0.85) * (outer ? 1 : -1);
      let gold = mix([150, 92, 24], [255, 226, 138], clamp01(0.5 + 0.55 * light));
      const edge = Math.min(d, RIM - d);
      gold = mix([60, 34, 8], gold, smoothstep(0, 3.5, edge));
      if (Math.abs(d - RIM / 2) < 1.6) gold = mix(gold, [255, 246, 200], 0.6);
      shield.rim.data.set([...gold.map(Math.round), Math.round(255 * Math.min(clamp01(d + 1), clamp01(RIM + 1 - d)))], o);
    }
  }
}

/** A soft dark shadow of a layer, below and right of it. */
function shadowOf(img) {
  const { width: w, height: h } = img;
  const small = resize(img, w / 10, h / 10);
  const out = blank(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) out.data.set([4, 10, 30, Math.round(255 * 0.75 * sample(small, (x - 5) / 10, (y - 7) / 10)[3])], (y * w + x) * 4);
  }
  return out;
}

/** Keeps a layer inside the shield, up to the middle of its rim. */
function inField(img) {
  const out = Buffer.from(img.data);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const o = (y * img.width + x) * 4 + 3;
      if (out[o]) out[o] = Math.round(out[o] * clamp01(shield.field.data[o] / 255));
    }
  }
  return { ...img, data: out };
}

/** Painting points within `r` px of the line from a to b. */
const along = ([x0, y0], [x1, y1], r) => (x, y) => {
  const dx = x1 - x0;
  const dy = y1 - y0;
  return Math.abs((x - x0) * dy - (y - y0) * dx) / Math.hypot(dx, dy) < r;
};

/**
 * A bow from its upper half (the hand hides the middle), strung and with an arrow on it, aimed
 * up and to the right. `tips` are how far up and how far back its tips are, in crest px.
 */
function strungBow(img, half, [up, back]) {
  const turn = -45;
  const to = [138, 182];
  const a = (turn * Math.PI) / 180;
  const at = ([u, v]) => [to[0] + u * Math.cos(a) - v * Math.sin(a), to[1] + u * Math.sin(a) + v * Math.cos(a)];
  const poly = (pts) => inPolygon(pts.map(at));
  const bar = (p, q, r) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [nx, ny] = [(-(q[1] - p[1]) / l) * r, ((q[0] - p[0]) / l) * r];
    return poly([[p[0] + nx, p[1] + ny], [q[0] + nx, q[1] + ny], [q[0] - nx, q[1] - ny], [p[0] - nx, p[1] - ny]]);
  };
  const string = blank(...CREST);
  for (const v of [-up, up]) paint(string, bar([back, v], [back - 34, 0], 2.2), () => [236, 226, 200]);
  const arrow = blank(...CREST);
  const nock = back - 34;
  paint(arrow, bar([nock, 0], [104, 0], 4.5), () => [196, 140, 76]);
  for (const side of [-1, 1]) {
    paint(arrow, poly([[nock - 8, 0], [nock - 20, side * 12], [nock + 14, side * 12], [nock + 30, 0]]), () => (side < 0 ? [236, 238, 246] : [176, 190, 220]));
    paint(arrow, poly([[144, 0], [94, side * 20], [104, 0]]), () => (side < 0 ? [240, 243, 250] : [150, 162, 188]));
  }
  return [string, layer(img, { ...half, to, turn }), arrow];
}

/**
 * The Angel's crest: divine power rather than a part of its painting. A burst of light behind a
 * gold eight-pointed star with a shining heart, white wings spread from it, and a halo above.
 * Tier II gets more rays, longer wings and a second star behind the first; Tier III more again,
 * and a second halo around the first.
 */
function divine(tier) {
  const [W, H] = CREST;
  const c = [150, 178];
  // The light: soft rays and a glow, drawn without a shadow.
  const light = blank(W, H);
  const rays = [12, 16, 20][tier - 1];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - c[0];
      const dy = y + 0.5 - c[1];
      const r = Math.hypot(dx, dy);
      const ray = Math.pow(Math.max(0, Math.cos(Math.atan2(dy, dx) * rays / 2)), 6);
      const a = clamp01(ray * (1 - smoothstep(30, 150, r)) * 0.85 + (1 - smoothstep(0, 95, r)) * 0.55);
      if (a > 0) light.data.set([255, 240, 190, Math.round(255 * a)], (y * W + x) * 4);
    }
  }
  light.noShadow = true;

  // Wings: fanned feathers, a darker gold edge under a white-to-gold body.
  const wings = blank(W, H);
  const feathers = [6, 7, 9][tier - 1];
  const reach = [1, 1.15, 1.22][tier - 1];
  for (const side of [-1, 1]) {
    for (let k = feathers - 1; k >= 0; k--) {
      const t = k / (feathers - 1);
      // Rising wings: the upper feathers longest, their tips up and out.
      const angle = ((4 + t * 66) * Math.PI) / 180;
      const len = (74 + t * 42) * reach;
      const wid = 12 + t * 2;
      const root = [c[0] + side * (30 - t * 8), c[1] + 14 - t * 30];
      const dir = [side * Math.cos(angle), -Math.sin(angle)];
      const nrm = [-dir[1], dir[0]];
      const at = (u, v) => [root[0] + dir[0] * u + nrm[0] * v, root[1] + dir[1] * u + nrm[1] * v];
      const feather = (grow) => inPolygon([at(-4, 0), at(len * 0.2, wid + grow), at(len * 0.7, wid * 0.9 + grow), at(len + grow, 0), at(len * 0.7, -wid * 0.6 - grow), at(len * 0.2, -wid * 0.8 - grow)]);
      paint(wings, feather(2.5), () => [168, 120, 40]);
      paint(wings, feather(0), (x, y) => {
        const u = ((x - root[0]) * dir[0] + (y - root[1]) * dir[1]) / len;
        return mix([255, 252, 240], [236, 206, 128], clamp01(u * 1.1));
      });
    }
  }

  // The halo above the star.
  const halo = blank(W, H);
  const ring = (rx, ry) => (x, y) => ((x - c[0]) / rx) ** 2 + ((y - 92) / ry) ** 2 <= 1;
  paint(halo, (x, y) => ring(50, 15)(x, y) && !ring(40, 9)(x, y), (x, y) => mix([255, 236, 150], [196, 132, 36], clamp01((y - 80) / 24)));
  if (tier === 3) paint(halo, (x, y) => ring(66, 24)(x, y) && !ring(59, 19)(x, y), (x, y) => mix([255, 246, 196], [214, 156, 56], clamp01((y - 72) / 40)));

  // The star: long points up, down and to the sides, short ones between; each point a lit and a
  // shaded facet, and a white-gold heart.
  const star = blank(W, H);
  const drawStar = (scale, turn, dimmer) => {
    for (let i = 0; i < 8; i++) {
      const a = ((i * 45 + turn) * Math.PI) / 180;
      const long = i % 2 === 0;
      const r = (long ? 76 : 44) * scale;
      const tip = [c[0] + Math.sin(a) * r, c[1] - Math.cos(a) * r];
      for (const side of [-1, 1]) {
        const b = a + (side * 22.5 * Math.PI) / 180;
        const base = [c[0] + Math.sin(b) * 21 * scale, c[1] - Math.cos(b) * 21 * scale];
        const lit = side < 0 ? [255, 234, 150] : [196, 128, 30];
        paint(star, inPolygon([c, base, tip]), () => lit.map((v) => v * dimmer));
      }
    }
  };
  if (tier >= 2) drawStar(0.8, 22.5, 0.8);
  drawStar(1, 0, 1);
  paint(star, (x, y) => Math.hypot(x - c[0], y - c[1]) < 15, (x, y) => mix([255, 255, 245], [255, 214, 110], Math.hypot(x - c[0], y - c[1]) / 15));
  return [light, wings, halo, star];
}

const pike = { from: [832, 420], to: [150, 236], tilt: 8.3, scale: 0.46, wide: 1.2, bright: 1.45, keep: (x, y) => along([893, 0], [800, 640], y < 300 ? 90 : 34)(x, y) && y < 520 };
const CRESTS = {
  pikeman: () => [
    layer(figures.pikeman, { ...pike, turn: -31 }),
    layer(figures.pikeman, { ...pike, turn: 31 }),
  ],
  archer: () => strungBow(figures.archer, { from: [803, 509], tilt: 12.6, scale: 0.29, wide: 1.7, mirror: 78, keep: inPolygon([[880, 0], [990, 0], [990, 240], [900, 450], [826, 450], [835, 330], [905, 230], [885, 70]]) }, [124, 6]),
  knight: () => [layer(figures.knight, { from: [840, 450], to: [150, 180], scale: 0.52, keep: inPolygon([[560, 1448], [700, 440], [778, 345], [862, 300], [884, 256], [904, 258], [932, 290], [955, 274], [968, 290], [1000, 340], [1086, 480], [1086, 700], [900, 1000]]) })],
  battlemage: () => [layer(figures.battlemage, { from: [880, 150], to: [150, 165], scale: 0.78, keep: (x, y) => x > 770 && y < 350 })],
  angel: () => divine(1),
  'pikeman-2': () => [layer(figures['pikeman-2'], { from: [940, 170], to: [150, 170], scale: 0.72, turn: -12, bright: 1.25 })],
  'archer-2': () => strungBow(figures['archer-2'], { from: [775, 560], tilt: 24, scale: 0.27, wide: 1.5, mirror: 75, keep: inPolygon([[905, 0], [1060, 0], [1060, 240], [900, 530], [820, 530], [825, 400], [900, 250], [905, 70]]) }, [124, 6]),
  'knight-2': () => [layer(figures['knight-2'], { from: [850, 470], to: [150, 180], scale: 0.52, keep: inPolygon([[560, 1448], [700, 470], [790, 380], [870, 330], [902, 293], [925, 284], [1010, 290], [1086, 480], [1086, 700], [900, 1000]]) })],
  'battlemage-2': () => [layer(figures['battlemage-2'], { from: [890, 150], to: [150, 165], scale: 0.74, keep: (x, y) => x > 740 && y < 360 })],
  'angel-2': () => divine(2),
  'pikeman-3': () => [layer(figures['pikeman-3'], { from: [215, 776], to: [150, 180], scale: 0.4, turn: -3, bright: 1.12, keep: inPolygon([[155, 425], [210, 452], [262, 482], [330, 523], [418, 548], [418, 610], [404, 690], [383, 775], [353, 860], [313, 940], [260, 1028], [205, 1108], [180, 1128], [150, 1105], [100, 1020], [55, 910], [25, 780], [15, 670], [15, 548], [70, 520], [120, 475]]) })],
  'archer-3': () => strungBow(figures['archer-3'], { from: [842, 566], tilt: 14.5, scale: 0.27, wide: 1.5, mirror: 60, keep: inPolygon([[905, 0], [1012, 0], [1012, 380], [965, 390], [905, 540], [850, 575], [815, 570], [830, 465], [870, 385], [930, 340], [915, 280], [888, 160], [893, 90]]) }, [124, 6]),
  'knight-3': () => [layer(figures['knight-3'], { from: [880, 430], to: [150, 180], scale: 0.52, keep: inPolygon([[560, 1448], [700, 560], [715, 400], [780, 295], [870, 260], [885, 215], [990, 225], [1050, 440], [1050, 640], [1000, 700], [980, 1000]]) })],
  'battlemage-3': () => [layer(figures['battlemage-3'], { from: [867, 215], to: [150, 172], scale: 0.62, keep: (x, y) => Math.hypot(x - 867, y - 222) < 210 || (x > 760 && y < 120) })],
  'angel-3': () => divine(3),
};
for (const [unit, layers] of Object.entries(CRESTS)) {
  if (!wanted(unit)) continue;
  let image = shield.field;
  for (const l of layers()) image = l.noShadow ? over(image, inField(l)) : over(over(image, inField(shadowOf(l))), inField(l));
  write(dir, `${unit}-crest`, over(image, shield.rim), ...CREST_DP);
}
console.log(`units/*-crest: ${CREST_DP.join(' × ')} dp`);

// ---------------------------------------------------------------------------
// The portrait's frame on the unit screen (UI Assets/Template - unit screen.png): its gold, the
// laurels and the shield, with the navy inside cleared, so the portrait fills it edge to edge.
// ---------------------------------------------------------------------------
{
  const [x0, y0, w, h] = [56, 222, 351, 474];
  const cutFrame = crop(source('Template - unit screen.png'), x0, y0, w, h);
  // The opening, with its cut corners; and the shield at the bottom, which keeps its navy.
  const opening = inPolygon([[100, 236], [362, 236], [391, 265], [391, 628], [366, 652], [96, 652], [71, 628], [71, 265]]);
  const plate = inPolygon([[190, 621], [231, 613], [272, 621], [272, 660], [250, 684], [231, 694], [212, 684], [190, 660]]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [tx, ty] = [x + x0 + 0.5, y + y0 + 0.5];
      if (!opening(tx, ty) || plate(tx, ty)) continue;
      const o = (y * w + x) * 4;
      const warm = cutFrame.data[o] - cutFrame.data[o + 2];
      cutFrame.data[o + 3] = Math.round(255 * smoothstep(-12, 34, warm));
    }
  }
  write(join(root, 'assets', 'kingdom', 'screens'), 'unit-frame', cutFrame, w / 3, h / 3);
  console.log('kingdom/screens/unit-frame');
}
