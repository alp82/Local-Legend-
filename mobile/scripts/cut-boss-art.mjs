// Cuts the weekend bosses' art (docs/bosses.md, "Art") from the lair monsters' painting in
// UI Assets/, 1448 × 1086, into assets/bosses/ and assets/map/. Run from mobile/ after changing it:
//   node scripts/cut-boss-art.mjs
//   bosses/<boss>: the boss alone, fading into the cards' navy (boss-card.tsx, boss-fight.tsx);
//   map/boss-<boss>: its face in a spiked ring, the pin on the map;
//   bosses/<artifact>-1, -2, -3: the thirds an artifact's medallion comes in, a piece each;
//   bosses/<artifact>-dim: the same medallion with nothing found yet, under the pieces;
//   bosses/<artifact>-great: the three merged, in a studded gold ring with light behind it.
// The artifacts are things the monsters wear in the painting: the rhino's horn, the goblin's keys,
// the shaman's amulet and the elder's horned crown.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { root, source, write, writePicture } from './art-io.mjs';
import { crop, inPolygon, resize } from './png.mjs';

const dir = join(root, 'assets', 'bosses');
const mapDir = join(root, 'assets', 'map');
mkdirSync(dir, { recursive: true });

const ART = source('Camp - Lair monsters.png');
/** The cards' navy (components/lair-ui.tsx LAIR_NAVY). */
const NAVY = [15, 34, 54];

const clamp01 = (t) => Math.max(0, Math.min(1, t));
const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Enlarges with a Lanczos filter, which keeps a painting's edges crisp (resize only shrinks well). */
function enlarge(img, width, height) {
  const lanczos = (x) => (x === 0 ? 1 : Math.abs(x) >= 3 ? 0 : (3 * Math.sin(Math.PI * x) * Math.sin((Math.PI * x) / 3)) / (Math.PI * x) ** 2);
  const pass = (src, sw, sh, dw) => {
    const out = new Float32Array(dw * sh * 4);
    for (let x = 0; x < dw; x++) {
      const at = ((x + 0.5) * sw) / dw - 0.5;
      const from = Math.floor(at) - 2;
      const w = [0, 1, 2, 3, 4, 5].map((i) => lanczos(at - from - i));
      const sum = w.reduce((a, b) => a + b, 0);
      for (let y = 0; y < sh; y++) {
        for (let c = 0; c < 4; c++) {
          let v = 0;
          for (let i = 0; i < 6; i++) v += w[i] * src[(y * sw + Math.max(0, Math.min(sw - 1, from + i))) * 4 + c];
          out[(y * dw + x) * 4 + c] = v / sum;
        }
      }
    }
    return out;
  };
  const turn = (src, w, h) => {
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) out[(x * h + y) * 4 + c] = src[(y * w + x) * 4 + c];
    return out;
  };
  const wide = pass(img.data, img.width, img.height, width);
  const tall = turn(pass(turn(wide, width, img.height), img.height, width, height), height, width);
  return { width, height, data: Buffer.from(Uint8ClampedArray.from(tall)) };
}

/** Fades the picture into the navy over a share of it at each edge: [top (or 0), right, bottom, left]. */
function fadeEdges(img, [top, right, bottom, left]) {
  const out = { ...img, data: Buffer.from(img.data) };
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const u = x / img.width;
      const v = y / img.height;
      const near = [top ? v / top : 1, (1 - u) / right, (1 - v) / bottom, u / left];
      const k = near.reduce((m, e) => m * ease(clamp01(e)), 1);
      const o = (y * img.width + x) * 4;
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(NAVY[c] + (img.data[o + c] - NAVY[c]) * k);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The bosses and their pins
// ---------------------------------------------------------------------------

/** Each boss: its picture's corner and width in the painting (5:4), and its face's square. */
const BOSSES = {
  brute: { at: [160, 0, 540], face: [372, 4, 318] },
  goblin: { at: [946, 262, 502], face: [1012, 384, 306] },
  shaman: { at: [650, 5, 560], face: [762, 58, 262] },
  elder: { at: [120, 385, 620], face: [292, 472, 272] },
};
const PICTURE = [360, 288];

/** The pin's size in dp, and in it the ring's middle and the face's radius. */
const PIN = { w: 60, h: 70, cx: 30, cy: 30, face: 21 };

/** A face in a dark red ring between gold lines, spikes around it, and a point below. */
function pin(face) {
  const S = 6;
  const [w, h, cx, cy, r] = [PIN.w * S, PIN.h * S, PIN.cx * S, PIN.cy * S, PIN.face * S];
  const img = { width: w, height: h, data: Buffer.alloc(w * h * 4) };
  const inside = enlarge(face, r * 2, r * 2);
  const GOLD = [242, 201, 95];
  const GOLD_DARK = [138, 92, 26];
  const RED = [122, 20, 28];
  const INK = [30, 8, 12];
  const spikes = Array.from({ length: 12 }, (_, i) => {
    // None where the point is.
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    if (i === 6) return null;
    const at = (d, turn) => [cx + Math.cos(a + turn) * d, cy + Math.sin(a + turn) * d];
    return [at(r * 1.2, -0.16), at(r * 1.41, 0), at(r * 1.2, 0.16)];
  }).filter(Boolean);
  const point = [
    [cx - r * 0.5, cy + r * 1.05],
    [cx, h - S],
    [cx + r * 0.5, cy + r * 1.05],
  ];
  const put = (o, rgb, a) => {
    const ba = img.data[o + 3] / 255;
    const oa = a + ba * (1 - a);
    if (oa === 0) return;
    for (let c = 0; c < 3; c++) img.data[o + c] = Math.round((rgb[c] * a + img.data[o + c] * ba * (1 - a)) / oa);
    img.data[o + 3] = Math.round(oa * 255);
  };
  const shapes = [...spikes, point].map(inPolygon);
  const grown = [...spikes, point].map((p) => {
    const [mx, my] = p.reduce(([a, b], [x, y]) => [a + x / 3, b + y / 3], [0, 0]);
    return inPolygon(p.map(([x, y]) => [mx + (x - mx) * 1.3, my + (y - my) * 1.22]));
  });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const light = 0.5 - (y - cy) / (r * 3);
      if (grown.some((f) => f(x, y))) put(o, INK, 1);
      if (shapes.some((f) => f(x, y))) put(o, mix(GOLD_DARK, GOLD, clamp01(light + 0.1)), 1);
      const ring = (from, to, rgb) => put(o, rgb, clamp01(to - d + 0.5) * clamp01(d - from + 0.5));
      ring(0, r * 1.27, INK);
      ring(0, r * 1.23, mix(GOLD_DARK, GOLD, clamp01(light)));
      ring(0, r * 1.17, mix([70, 10, 18], RED, clamp01(light)));
      ring(0, r * 1.05, mix(GOLD, GOLD_DARK, clamp01(light)));
      if (d < r + 1) {
        const fx = Math.min(inside.width - 1, Math.max(0, Math.round(x - cx + r)));
        const fy = Math.min(inside.height - 1, Math.max(0, Math.round(y - cy + r)));
        const f = (fy * inside.width + fx) * 4;
        const shade = 1.06 - 0.35 * clamp01((d / r - 0.7) / 0.3);
        put(o, [0, 1, 2].map((c) => Math.min(255, inside.data[f + c] * shade)), clamp01(r - d + 0.5));
      }
    }
  }
  return img;
}

for (const [boss, { at: [x, y, w], face: [fx, fy, side] }] of Object.entries(BOSSES)) {
  const big = enlarge(crop(ART, x, y, w, Math.round((w * 4) / 5)), PICTURE[0] * 3, PICTURE[1] * 3);
  await writePicture(dir, boss, fadeEdges(big, [0, 0.16, 0.36, 0.16]), PICTURE[0], PICTURE[1], 84);
  write(mapDir, `boss-${boss}`, pin(crop(ART, fx, fy, side, side)), PIN.w, PIN.h);
}

// ---------------------------------------------------------------------------
// The artifacts
// ---------------------------------------------------------------------------

/**
 * Each artifact's outline in the painting, clockwise, holes in it, the light behind it, how much
 * of the medallion it fills, and its turn in degrees.
 */
const ARTIFACTS = {
  rhinoHorn: {
    glow: [214, 76, 52],
    fill: 0.92,
    turn: 14,
    outline: [
      [559, 5.5], [580, 15.5], [597.5, 30], [612.5, 46], [626, 62.5], [637.5, 80], [645, 97.5], [650, 115], [652, 135], [651, 155],
      [647, 172], [640.5, 187], [632, 200.5], [624, 210.5], [612.5, 211], [601, 206.5], [590, 197], [580, 184], [568.5, 173.5], [560.5, 164],
      [558.5, 156], [561, 152.5], [570.5, 144.5], [580.5, 130], [587, 112.5], [588.5, 92.5], [588, 72.5], [583.5, 52.5], [576, 32.5], [567, 17.5],
    ],
  },
  goblinKeys: {
    glow: [120, 170, 70],
    fill: 0.96,
    turn: -14,
    outline: [
      [1011.5, 933.5], [1020, 929.5], [1040, 930], [1049, 938.5], [1053.5, 951], [1051.5, 964], [1045, 975], [1036, 979], [1033, 985], [1029, 988],
      [1024, 1024.5], [1030, 1025], [1031, 1031], [1026.5, 1040], [1027, 1048], [1020, 1058], [999, 1056.5], [998.5, 1051], [1005, 1027.5], [1014, 988],
      [1009.5, 986.5], [994, 1042.5], [989, 1058], [981.5, 1058.5], [972.5, 1050], [979.5, 1025.5], [987.5, 1025], [1001, 986], [997, 981], [1000, 970],
      [998.5, 960], [1002.5, 945],
    ],
    holes: [[[1014, 941], [1021.5, 937], [1033, 937.5], [1040.5, 941.5], [1043.5, 951], [1040.5, 963], [1033, 970], [1029, 966], [1022, 965], [1011.5, 966], [1007, 961], [1007.5, 950]]],
  },
  stormAmulet: {
    glow: [110, 130, 240],
    fill: 0.86,
    turn: 0,
    outline: [
      [723.5, 497], [724.5, 485], [730, 472], [738.5, 459], [750, 447.5], [764, 440.5], [780, 437.5], [795, 438.5], [807.5, 443.5], [817.5, 452],
      [824, 463.5], [827.5, 476], [828, 490], [825, 502.5], [819, 515], [809, 527.5], [795, 535], [780, 539], [764, 539], [749, 535.5], [740.5, 536], [736, 526], [727.5, 514],
    ],
  },
  stoneCrown: {
    glow: [232, 128, 40],
    fill: 0.98,
    turn: 0,
    outline: [
      [317.5, 394], [290.5, 419.5], [275, 444], [269, 467], [272.5, 487], [279.5, 498], [295, 503.5], [323, 507], [307, 481.5], [369, 474.5], [404, 498], [427.5, 508],
      [444, 486], [458.5, 504], [468, 523], [488, 525.5], [501.5, 512], [503, 485], [497, 462], [483.5, 442], [470, 427.5], [495, 444.5], [517.5, 467], [535.5, 492],
      [546.5, 517], [548.5, 544], [544.5, 573], [522, 577.5], [503, 573], [488, 553], [463, 568], [452, 564], [440.5, 559], [418, 553], [390.5, 546.5], [368, 543],
      [350, 549.5], [331, 561], [313, 574], [296, 583], [284, 580], [272, 566], [258.5, 563.5], [220, 556], [213.5, 535], [210.5, 496], [220.5, 465], [236.5, 440], [259, 417.5], [286, 402.5],
    ],
  },
};

/** The medallion's size in dp, and its pixels while it's made. */
const MEDAL = 96;
const PX = MEDAL * 3;
const MID = PX / 2;
/** The plain medallion's edge, and the great one's: its studded ring reaches farther out. */
const EDGE = PX * 0.44;

/** The artifact alone on nothing, turned and centered in a PX square. */
function cutArtifact({ outline, holes = [], fill, turn }) {
  const xs = outline.map((p) => p[0]);
  const ys = outline.map((p) => p[1]);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const a = (turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  // Turned around its middle, then as large as fits the medallion.
  const at = ([x, y]) => [cos * (x - (x0 + x1) / 2) - sin * (y - (y0 + y1) / 2), sin * (x - (x0 + x1) / 2) + cos * (y - (y0 + y1) / 2)];
  const spun = outline.map(at);
  const lo = [Math.min(...spun.map((p) => p[0])), Math.min(...spun.map((p) => p[1]))];
  const hi = [Math.max(...spun.map((p) => p[0])), Math.max(...spun.map((p) => p[1]))];
  const reach = Math.max(...spun.map(([x, y]) => Math.hypot(x - (lo[0] + hi[0]) / 2, y - (lo[1] + hi[1]) / 2)));
  const k = (EDGE * fill) / reach;
  const pad = 6;
  const box = crop(ART, Math.floor(x0) - 0, Math.max(0, Math.floor(y0) - pad), Math.ceil(x1 - x0) + pad, Math.ceil(y1 - y0) + 2 * pad);
  const [bx, by] = [Math.floor(x0), Math.max(0, Math.floor(y0) - pad)];
  const Z = 4;
  const big = enlarge(box, box.width * Z, box.height * Z);
  const solid = inPolygon(outline);
  const gaps = holes.map(inPolygon);
  const out = { width: PX, height: PX, data: Buffer.alloc(PX * PX * 4) };
  const [ox, oy] = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      let hits = 0;
      const sum = [0, 0, 0];
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 3; i++) {
          const u = (x + (i + 0.5) / 3 - MID) / k + ox;
          const v = (y + (j + 0.5) / 3 - MID) / k + oy;
          const sx = cos * u + sin * v + (x0 + x1) / 2;
          const sy = -sin * u + cos * v + (y0 + y1) / 2;
          if (!solid(sx, sy) || gaps.some((g) => g(sx, sy))) continue;
          const px = Math.max(0, Math.min(big.width - 1, Math.round((sx - bx) * Z)));
          const py = Math.max(0, Math.min(big.height - 1, Math.round((sy - by) * Z)));
          hits++;
          for (let c = 0; c < 3; c++) sum[c] += big.data[(py * big.width + px) * 4 + c];
        }
      }
      if (!hits) continue;
      const o = (y * PX + x) * 4;
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.max(0, Math.min(255, Math.round((sum[c] / hits - 20) * 1.16 + 20)));
      out.data[o + 3] = Math.round((hits / 9) * 255);
    }
  }
  return out;
}

/** How near each pixel is to the artifact, 1 on it to 0 at `reach` px: its shadow and its glow. */
function halo(cut, reach) {
  let field = new Float32Array(PX * PX);
  for (let i = 0; i < field.length; i++) field[i] = cut.data[i * 4 + 3] / 255;
  const box = Math.max(1, Math.round(reach / 3));
  const blur = (src, step, other) => {
    const out = new Float32Array(src.length);
    for (let l = 0; l < PX; l++) {
      let sum = 0;
      for (let i = -box; i <= box; i++) sum += src[l * other + Math.max(0, i) * step];
      for (let i = 0; i < PX; i++) {
        out[l * other + i * step] = sum / (2 * box + 1);
        sum += src[l * other + Math.min(PX - 1, i + box + 1) * step] - src[l * other + Math.max(0, i - box) * step];
      }
    }
    return out;
  };
  for (let n = 0; n < 3; n++) field = blur(blur(field, 1, PX), PX, 1);
  return field;
}

/** The medallion with the artifact on it, `great` or plain. */
function medallion(cut, glow, great) {
  const out = { width: PX, height: PX, data: Buffer.alloc(PX * PX * 4) };
  const near = halo(cut, great ? 34 : 22);
  const shadow = halo(cut, 12);
  const GOLD = [246, 208, 104];
  const GOLD_DARK = [126, 82, 22];
  const edge = great ? EDGE * 0.98 : EDGE;
  const outer = great ? PX * 0.485 : EDGE;
  const studs = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    return [MID + Math.cos(a) * (outer - PX * 0.026), MID + Math.sin(a) * (outer - PX * 0.026)];
  });
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      const [dx, dy] = [x + 0.5 - MID, y + 0.5 - MID];
      const d = Math.hypot(dx, dy);
      const cover = clamp01(outer - d + 0.5);
      if (!cover) continue;
      const i = y * PX + x;
      const o = i * 4;
      const t = clamp01(d / edge);
      // The ground: the artifact's own light in the middle, dark at the rim; rays behind a great one.
      let rgb = mix(mix(glow, [255, 246, 214], great ? 0.35 : 0.05), [14, 16, 30], ease(clamp01(great ? t * 0.95 : 0.3 + t * 0.75)));
      if (great) {
        const ray = 0.5 + 0.5 * Math.cos(Math.atan2(dy, dx) * 14 + 0.4);
        rgb = mix(rgb, [255, 232, 160], ray ** 3 * 0.5 * (1 - t));
      }
      const lit = clamp01(near[i] * (great ? 1.7 : 1.1));
      rgb = mix(rgb, great ? [255, 236, 170] : mix(glow, [255, 230, 190], 0.4), lit * (great ? 0.75 : 0.4));
      // The artifact's shadow falls a little below it.
      const below = shadow[Math.max(0, y - 6) * PX + x];
      rgb = mix(rgb, [8, 8, 16], clamp01(below * 1.2) * 0.55);
      const a = cut.data[o + 3] / 255;
      rgb = mix(rgb, [cut.data[o], cut.data[o + 1], cut.data[o + 2]].map((v) => Math.min(255, v * (great ? 1.12 : 1))), a);
      // The rim.
      const light = clamp01(0.5 - (dy + dx * 0.4) / (outer * 1.7));
      const rim = (from, to, color) => {
        rgb = mix(rgb, color, clamp01(to - d + 0.5) * clamp01(d - from + 0.5));
      };
      if (great) {
        rim(edge - 9, outer, [58, 34, 8]);
        rim(edge - 7, outer - 2, mix(GOLD_DARK, GOLD, light));
        rim(edge - 1, outer - 8, mix(GOLD, GOLD_DARK, light));
        for (const [sx, sy] of studs) {
          const s = Math.hypot(x + 0.5 - sx, y + 0.5 - sy);
          if (s < 9) rgb = mix(rgb, s < 6.4 ? mix(glow, [255, 255, 255], clamp01(0.75 - s / 9 - (y - sy) / 14)) : [58, 34, 8], clamp01(9 - s));
        }
      } else {
        rim(edge - 7, edge, [44, 26, 8]);
        rim(edge - 5.5, edge - 1.5, mix(GOLD_DARK, GOLD, light));
      }
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(Math.max(0, Math.min(255, rgb[c])));
      out.data[o + 3] = Math.round(cover * 255);
    }
  }
  return out;
}

/** The breaks between the three pieces: from the middle to the rim, jagged, each its own way. */
const BREAKS = [-90, 28, 152].map((deg, n) => {
  const a = (deg * Math.PI) / 180;
  const jag = [0, 9, -7, 10, -8, 6, 0].map((v, i) => (n % 2 ? -v : v) * (i === 6 ? 0 : 1));
  return jag.map((side, i) => {
    const r = (i / 6) * PX * 0.52;
    return [MID + Math.cos(a) * r - Math.sin(a) * side, MID + Math.sin(a) * r + Math.cos(a) * side];
  });
});
const around = (deg) => [MID + Math.cos((deg * Math.PI) / 180) * PX, MID + Math.sin((deg * Math.PI) / 180) * PX];
const PIECES = [
  [...BREAKS[0], around(-90), around(-31), around(28), ...[...BREAKS[1]].reverse()],
  [...BREAKS[1], around(28), around(90), around(152), ...[...BREAKS[2]].reverse()],
  [...BREAKS[2], around(152), around(211), around(270), ...[...BREAKS[0]].reverse()],
].map(inPolygon);

/** How far a point is from the nearest break, in px. */
function toBreak(x, y) {
  let best = Infinity;
  for (const line of BREAKS) {
    for (let i = 1; i < line.length; i++) {
      const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
      const t = clamp01(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2));
      best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
    }
  }
  return best;
}

/** One third of the medallion, with a light edge where it broke. */
function piece(medal, inside) {
  const out = { width: PX, height: PX, data: Buffer.from(medal.data) };
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      const o = (y * PX + x) * 4;
      if (!out.data[o + 3]) continue;
      const d = inside(x + 0.5, y + 0.5) ? toBreak(x + 0.5, y + 0.5) : 0;
      const a = clamp01(d - 1.6);
      const edge = clamp01(5 - d) * 0.7;
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(out.data[o + c] + ([255, 226, 160][c] - out.data[o + c]) * edge);
      out.data[o + 3] = Math.round(out.data[o + 3] * a);
    }
  }
  return out;
}

/** The medallion before any piece is found: a shadow of it, with its breaks drawn in. */
function dimmed(medal) {
  const out = { width: PX, height: PX, data: Buffer.from(medal.data) };
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      const o = (y * PX + x) * 4;
      if (!out.data[o + 3]) continue;
      const gray = 0.3 * out.data[o] + 0.59 * out.data[o + 1] + 0.11 * out.data[o + 2];
      const line = clamp01(2.4 - toBreak(x + 0.5, y + 0.5)) * 0.6;
      const rgb = mix(mix([20, 38, 58], [92, 112, 138], (gray / 255) * 0.8), [150, 128, 80], line);
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(rgb[c]);
      out.data[o + 3] = Math.round(out.data[o + 3] * 0.9);
    }
  }
  return out;
}

for (const [name, artifact] of Object.entries(ARTIFACTS)) {
  const cut = cutArtifact(artifact);
  const plain = medallion(cut, artifact.glow, false);
  PIECES.forEach((inside, i) => write(dir, `${name}-${i + 1}`, piece(plain, inside), MEDAL, MEDAL));
  write(dir, `${name}-dim`, dimmed(plain), MEDAL, MEDAL);
  write(dir, `${name}-great`, medallion(cut, artifact.glow, true), MEDAL, MEDAL);
}
console.log(`bosses/${Object.keys(BOSSES).join(', ')}; map/boss-*; bosses/${Object.keys(ARTIFACTS).join(', ')}`);

// A contact sheet to look at while changing this: node scripts/cut-boss-art.mjs --sheet file.png
const sheetAt = process.argv.indexOf('--sheet');
if (sheetAt > 0) {
  const { readFileSync, writeFileSync } = await import('node:fs');
  const { readPng, writePng } = await import('./png.mjs');
  const files = [
    ...Object.keys(BOSSES).map((b) => join(mapDir, `boss-${b}@3x.png`)),
    ...Object.keys(ARTIFACTS).flatMap((a) => ['1', '2', '3', 'dim', 'great'].map((k) => join(dir, `${a}-${k}@3x.png`))),
  ];
  const [cw, ch, cols] = [300, 300, 6];
  const sheet = { width: cw * cols, height: ch * Math.ceil(files.length / cols), data: Buffer.alloc(cw * cols * ch * Math.ceil(files.length / cols) * 4) };
  for (let i = 0; i < sheet.data.length; i += 4) sheet.data.set([...NAVY, 255], i);
  files.forEach((f, n) => {
    const img = readPng(readFileSync(f));
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const s = (y * img.width + x) * 4;
        const o = ((Math.floor(n / cols) * ch + y + 4) * sheet.width + (n % cols) * cw + x + 4) * 4;
        const a = img.data[s + 3] / 255;
        for (let c = 0; c < 3; c++) sheet.data[o + c] = Math.round(sheet.data[o + c] * (1 - a) + img.data[s + c] * a);
      }
    }
  });
  writeFileSync(process.argv[sheetAt + 1], writePng(resize(sheet, sheet.width / 2, sheet.height / 2)));
}
