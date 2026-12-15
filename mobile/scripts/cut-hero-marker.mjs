// Cuts the hero who marks the player's location on the map (components/hero-map-marker.tsx), into
// assets/map/ (docs/art.md, "The hero on the map"). Run from mobile/ after changing the paintings:
//   node scripts/cut-hero-marker.mjs
//
// Sources in UI Assets/:
//   Map hero - walking.png, Map hero - idle.png: 8 frames each, 4 columns × 2 rows, the hero
//     standing on a glowing compass ring;
//   Map hero - compass circle.png: the compass circle on its own.
//
// The map draws the circle and the hero as two layers, so the ring painted under the hero's feet
// is cut out of every frame: everything in the ring's ellipse goes, except the shoes and the legs
// above them, traced by hand per frame (KEEP). The ring's own glow, and the white haze around the
// idle frames, go too. The new circle is drawn under the feet in the same place, so the bits of
// ring left right around the shoes vanish into it.
//
// Every frame is then shifted so the center of its painted ring (where the feet stand) is the same
// point, and cut to one box shared by both sheets with that point on its vertical center line,
// so mirroring the hero (walking left) keeps the feet in place. Writes:
//   assets/map/hero-walk.png, hero-idle.png: 8 frames side by side (@2x, @3x too);
//   assets/map/hero-compass.png;
//   src/lib/heroSprites.generated.ts: the frame size and where the feet are in it.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { root, source, write } from './art-io.mjs';
import { blank, crop, inEllipse, inPolygon, trim } from './png.mjs';

const FRAMES = 8;
const COLS = 4;
/** Frame height at 1x, in dp: the tallest the map shows the hero, so it stays sharp up to there. */
const FRAME_H = 64;
/** The compass circle's width at 1x, in dp. */
const CIRCLE_W = 48;

/**
 * The painted ring and its glow, in frame coordinates (both sheets paint it in about the same
 * place). Below CUT_Y everything in it goes but KEEP; above, only the glow (see clean).
 */
const RING = inEllipse(218, 362, 168, 86);
const CUT_Y = 300;
/** Nothing of the hero is lower than this (the lowest sole is at 399): the ring's bottom edge is. */
const FLOOR_Y = 405;

// Shoes and the legs over them below CUT_Y, per frame, traced on a 10 px grid.
const IDLE_LEFT = [[170, 300], [218, 300], [218, 330], [212, 345], [215, 380], [207, 393], [185, 394], [164, 384], [159, 365], [164, 343], [170, 330]];
const IDLE_RIGHT = [[233, 300], [263, 300], [263, 316], [281, 328], [293, 343], [293, 359], [281, 368], [250, 366], [231, 360], [225, 340], [229, 322]];
const KEEP = {
  walk: [
    [
      [[158, 300], [208, 300], [211, 320], [209, 339], [199, 346], [175, 343], [161, 331], [157, 312]],
      [[225, 300], [263, 300], [263, 334], [276, 344], [286, 361], [291, 378], [289, 389], [270, 393], [240, 391], [221, 386], [219, 365], [223, 345]],
    ],
    [
      [[175, 300], [213, 300], [215, 318], [206, 329], [185, 327], [175, 316]],
      [[223, 300], [259, 300], [259, 334], [273, 342], [286, 359], [293, 378], [289, 389], [270, 393], [240, 391], [224, 386], [221, 365], [224, 345]],
    ],
    [
      [[156, 300], [206, 300], [209, 320], [204, 336], [180, 339], [159, 329], [155, 312]],
      [[244, 300], [276, 300], [273, 334], [291, 339], [303, 354], [301, 373], [291, 391], [270, 399], [249, 398], [231, 391], [227, 372], [234, 355], [244, 345]],
    ],
    [
      [[174, 300], [216, 300], [218, 320], [211, 333], [190, 331], [175, 319]],
      [[237, 300], [266, 300], [266, 334], [281, 344], [296, 359], [301, 375], [293, 389], [265, 391], [239, 388], [231, 372], [233, 352]],
    ],
    [
      [[190, 300], [236, 300], [236, 325], [229, 341], [209, 341], [194, 331], [189, 315]],
      [[232, 300], [259, 300], [259, 334], [276, 342], [288, 361], [291, 378], [286, 391], [265, 393], [240, 391], [219, 386], [217, 365], [227, 345], [231, 335]],
    ],
    [[[203, 300], [263, 300], [263, 328], [257, 340], [265, 352], [271, 370], [269, 387], [250, 393], [222, 391], [199, 383], [196, 362], [202, 342]]],
    [
      [[177, 300], [223, 300], [223, 318], [219, 340], [221, 352], [213, 363], [190, 363], [169, 356], [162, 340], [169, 320], [179, 312]],
      [[261, 300], [293, 300], [293, 327], [313, 337], [331, 351], [329, 363], [311, 371], [285, 371], [267, 366], [259, 350], [261, 335]],
    ],
    [
      [[165, 300], [213, 300], [215, 325], [211, 346], [195, 349], [174, 343], [165, 325]],
      [[233, 300], [267, 300], [267, 337], [283, 347], [296, 364], [301, 380], [293, 393], [270, 395], [245, 391], [229, 383], [227, 360], [233, 345]],
    ],
  ],
  idle: Array.from({ length: FRAMES }, () => [IDLE_LEFT, IDLE_RIGHT]),
};

const clamp01 = (t) => Math.max(0, Math.min(1, t));

function hsl(r, g, b) {
  const mx = Math.max(r, g, b) / 255;
  const mn = Math.min(r, g, b) / 255;
  const l = (mx + mn) / 2;
  const d = mx - mn;
  return { s: d === 0 ? 0 : l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn), l };
}

/** One frame of a sheet, as painted. */
function frameOf(sheet, f) {
  const cell = sheet.width / COLS;
  const x0 = Math.round((f % COLS) * cell);
  const y0 = Math.round(Math.floor(f / COLS) * cell);
  return crop(sheet, x0, y0, Math.floor(cell), Math.floor(cell));
}

/**
 * Clears the ring, its glow and (with `haze`) the white haze; returns the frame and the center of
 * its painted ring.
 */
function clean(img, keepPolys, haze) {
  const keep = keepPolys.map(inPolygon);
  const out = { ...img, data: Buffer.from(img.data) };
  let rx0 = Infinity;
  let rx1 = -Infinity;
  let ry0 = Infinity;
  let ry1 = -Infinity;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const o = (y * img.width + x) * 4;
      const [r, g, b, a] = img.data.subarray(o, o + 4);
      const { s, l } = hsl(r, g, b);
      const ring = RING(x, y) && !keep.some((inside) => inside(x, y));
      // The ring itself, as painted: remember where it is, to find its center.
      if (ring && y >= CUT_Y && a > 200) {
        rx0 = Math.min(rx0, x);
        rx1 = Math.max(rx1, x);
        ry0 = Math.min(ry0, y);
        ry1 = Math.max(ry1, y);
      }
      if (y > FLOOR_Y) {
        out.data[o + 3] = 0;
        continue;
      }
      // The white haze the idle frames sit in: pale and up to about 80% opaque, where the hero is
      // opaque, even his cream shirt. Faded out over the last stretch, so his edges stay soft.
      if (haze && a < 240 && s < 0.3 && l > 0.68) out.data[o + 3] = Math.round(a * clamp01((a - 210) / 30));
      // And its faint grey veil (5–25% opaque), which shows on dark ground. The hero's own soft
      // edges are colored or dark.
      if (haze && a < 64 && s < 0.25 && l > 0.45) out.data[o + 3] = 0;
      if (!ring) continue;
      if (y >= CUT_Y) {
        out.data[o + 3] = 0;
      } else if (haze && l > 0.72) {
        // The idle frames' glow between the legs, over the ring: pale, and nothing pale of the
        // hero's is that low but his shoes (KEEP). The walking frames lift a shoe up here.
        out.data[o + 3] = 0;
      } else if (a < 200) {
        // Glow above the ring, over the background: soft and see-through. Fade it out, so the
        // hero's own edges (opaque) stay.
        out.data[o + 3] = Math.round(a * clamp01((a - 120) / 80));
      }
    }
  }
  return { img: out, center: [(rx0 + rx1) / 2, (ry0 + ry1) / 2] };
}

/** Bounding box of the visible pixels, relative to `[ax, ay]`. */
function extent(img, [ax, ay], min = 24) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] > min) {
        x0 = Math.min(x0, x - ax);
        x1 = Math.max(x1, x - ax);
        y0 = Math.min(y0, y - ay);
        y1 = Math.max(y1, y - ay);
      }
    }
  }
  return { x0, x1, y0, y1 };
}

/** `img` placed so its point `[ax, ay]` lands at `[bx, by]` of a `w` × `h` box. */
function place(img, [ax, ay], w, h, [bx, by]) {
  const out = blank(w, h);
  const dx = Math.round(bx - ax);
  const dy = Math.round(by - ay);
  for (let y = 0; y < img.height; y++) {
    const ty = y + dy;
    if (ty < 0 || ty >= h) continue;
    for (let x = 0; x < img.width; x++) {
      const tx = x + dx;
      if (tx < 0 || tx >= w) continue;
      img.data.copy(out.data, (ty * w + tx) * 4, (y * img.width + x) * 4, (y * img.width + x + 1) * 4);
    }
  }
  return out;
}

const sheets = {};
for (const [name, file] of [['walk', 'Map hero - walking.png'], ['idle', 'Map hero - idle.png']]) {
  const sheet = source(file);
  const frames = Array.from({ length: FRAMES }, (_, f) => clean(frameOf(sheet, f), KEEP[name][f], name === 'idle'));
  console.log(`${name}: ring centers ${frames.map((c) => c.center.map(Math.round).join(',')).join('  ')}`);
  // Each sheet paints its ring in one place, and the measured centers wander by a few pixels
  // where a shoe hides part of it: the median holds every frame's feet still.
  const median = (vs) => [...vs].sort((p, q) => p - q)[vs.length >> 1];
  const center = [0, 1].map((i) => median(frames.map((c) => c.center[i])));
  sheets[name] = frames.map(({ img }) => ({ img, center }));
}

// One box for every frame of both sheets, the feet on its vertical center line.
const all = Object.values(sheets).flat();
const ext = all.map(({ img, center }) => extent(img, center));
const half = Math.ceil(Math.max(...ext.map((e) => Math.max(-e.x0, e.x1)))) + 2;
const top = Math.ceil(Math.max(...ext.map((e) => -e.y0))) + 2;
const bottom = Math.ceil(Math.max(...ext.map((e) => e.y1))) + 2;
const W = 2 * half;
const H = top + bottom;
const frameW = Math.round((FRAME_H * W) / H);
console.log(`frame ${W} × ${H} px, feet at (${half}, ${top}); ${frameW} × ${FRAME_H} dp`);

const dir = join(root, 'assets', 'map');
for (const [name, frames] of Object.entries(sheets)) {
  const strip = blank(W * FRAMES, H);
  frames.forEach(({ img, center }, f) => {
    const box = place(img, center, W, H, [half, top]);
    for (let y = 0; y < H; y++) box.data.copy(strip.data, (y * strip.width + f * W) * 4, y * W * 4, (y + 1) * W * 4);
  });
  write(dir, `hero-${name}`, strip, frameW * FRAMES, FRAME_H);
}

const circle = trim(source('Map hero - compass circle.png'), { min: 24, pad: 2 });
const circleH = Math.round((CIRCLE_W * circle.height) / circle.width);
write(dir, 'hero-compass', circle, CIRCLE_W, circleH);

writeFileSync(
  join(root, 'src', 'lib', 'heroSprites.generated.ts'),
  `// Written by scripts/cut-hero-marker.mjs. Don't edit: change the script and run it again.

/** Frames in each strip (assets/map/hero-walk.png, hero-idle.png), side by side. */
export const HERO_FRAMES = ${FRAMES};
/** One frame's size at 1x, in dp: the strips are HERO_FRAMES frames wide. */
export const HERO_FRAME = { width: ${frameW}, height: ${FRAME_H} } as const;
/** Where the feet stand in a frame, as shares of its size: on the vertical center line. */
export const HERO_FEET = { x: 0.5, y: ${(top / H).toFixed(4)} } as const;
/** The compass circle's size at 1x (assets/map/hero-compass.png), in dp. */
export const HERO_COMPASS = { width: ${CIRCLE_W}, height: ${circleH} } as const;
`,
);
console.log('Wrote assets/map/hero-walk, hero-idle, hero-compass and src/lib/heroSprites.generated.ts');
