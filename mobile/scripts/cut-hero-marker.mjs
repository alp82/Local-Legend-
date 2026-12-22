// Cuts the hero and the heroine who mark the player's location on the map
// (components/hero-map-marker.tsx), into assets/map/ (docs/art.md, "The hero on the map"). Run from
// mobile/ after changing the paintings:
//   node scripts/cut-hero-marker.mjs
//
// Sources in UI Assets/:
//   Map hero - walking.png, Map hero - idle.png, Map heroine - walking.png, Map heroine - idle.png:
//     8 frames each, 4 columns × 2 rows, standing on a glowing compass ring;
//   Map hero - compass circle.png: the compass circle on its own.
//
// The map draws the circle and the hero as two layers, so the ring painted under the hero's feet
// is cut out of every frame: everything in the ring's ellipse goes, except the shoes and the legs
// above them, traced by hand per frame (keep). The ring's own glow, the white haze around the
// hero's idle frames, and the grey backdrop behind the heroine's go too. The new circle is drawn
// under the feet in the same place, so the bits of ring left right around the shoes vanish into it.
//
// Every frame is then shifted so the center of its painted ring (where the feet stand) is the same
// point, and cut to one box shared by both of a look's sheets with that point on its vertical
// center line, so mirroring the hero (walking left) keeps the feet in place. Writes:
//   assets/map/hero-walk.png, hero-idle.png, heroine-walk.png, heroine-idle.png: 8 frames side by
//     side (@2x, @3x too);
//   assets/map/hero-compass.png;
//   src/lib/heroSprites.generated.ts: each look's frame size and where the feet are in it.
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

/** Below this, in frame coordinates, everything in the painted ring goes but the shoes and legs; above, only its glow. */
const CUT_Y = 300;

// The hero's shoes and the legs over them below CUT_Y, per frame, traced on a 10 px grid.
const IDLE_LEFT = [[170, 300], [218, 300], [218, 330], [212, 345], [215, 380], [207, 393], [185, 394], [164, 384], [159, 365], [164, 343], [170, 330]];
const IDLE_RIGHT = [[233, 300], [263, 300], [263, 316], [281, 328], [293, 343], [293, 359], [281, 368], [250, 366], [231, 360], [225, 340], [229, 322]];
const HERO_KEEP = {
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

// The heroine's. Standing, her feet never move but her legs do: those are told by their color (LEGS).
const HEROINE_KEEP = {
  walk: [
    [
      [[146, 302], [149, 300], [204, 300], [190, 307], [184, 307], [183, 313], [182, 318], [179, 327], [177, 338], [178, 344], [183, 348], [184, 354], [183, 359], [173, 361], [164, 359], [156, 350], [151, 341], [149, 329], [144, 322], [142, 311]],
      [[208, 300], [207, 315], [209, 325], [210, 335], [212, 345], [214, 351], [215, 359], [211, 360], [209, 364], [206, 371], [205, 381], [203, 389], [204, 397], [214, 400], [223, 400], [230, 407], [242, 410], [255, 409], [266, 405], [271, 399], [271, 393], [268, 390], [262, 388], [256, 383], [252, 377], [248, 370], [243, 365], [239, 360], [233, 358], [232, 352], [234, 345], [236, 331], [239, 315], [245, 300]],
    ],
    [
      [[148, 300], [149, 307], [151, 317], [152, 325], [153, 333], [156, 340], [163, 347], [168, 350], [175, 350], [181, 346], [182, 340], [180, 336], [180, 327], [182, 315], [185, 309], [187, 303], [194, 300]],
      [[213, 300], [212, 311], [213, 321], [215, 333], [216, 343], [218, 350], [219, 359], [216, 361], [212, 366], [210, 373], [209, 381], [207, 387], [208, 395], [216, 401], [226, 402], [234, 407], [244, 411], [260, 412], [271, 407], [273, 401], [271, 394], [266, 389], [260, 383], [255, 377], [250, 369], [244, 363], [239, 358], [238, 350], [240, 339], [242, 325], [245, 311], [248, 300]],
    ],
    [
      [[145, 300], [146, 311], [147, 325], [148, 333], [150, 340], [157, 347], [163, 350], [171, 350], [176, 347], [177, 341], [175, 336], [176, 327], [179, 317], [183, 310], [182, 305], [186, 303], [195, 300]],
      [[226, 300], [223, 311], [224, 319], [227, 329], [230, 339], [232, 349], [234, 354], [237, 355], [237, 367], [233, 369], [232, 375], [232, 385], [231, 395], [232, 403], [233, 408], [242, 410], [252, 409], [262, 404], [270, 398], [282, 392], [292, 385], [295, 377], [295, 369], [290, 362], [285, 361], [279, 362], [273, 365], [268, 361], [262, 357], [257, 356], [255, 349], [257, 349], [257, 337], [257, 325], [257, 311], [258, 300]],
    ],
    [
      [[144, 300], [145, 311], [147, 323], [148, 335], [150, 343], [156, 350], [163, 355], [169, 357], [177, 354], [180, 350], [180, 345], [177, 341], [176, 332], [179, 321], [183, 313], [184, 308], [183, 306], [188, 305], [196, 301], [200, 300]],
      [[227, 300], [225, 309], [225, 321], [229, 333], [234, 343], [237, 351], [240, 359], [243, 361], [244, 373], [242, 375], [240, 381], [240, 391], [239, 400], [240, 411], [243, 415], [256, 417], [266, 416], [278, 412], [292, 407], [302, 401], [305, 395], [304, 389], [300, 385], [293, 385], [288, 388], [286, 382], [281, 376], [275, 369], [268, 367], [262, 367], [262, 358], [263, 355], [262, 345], [261, 325], [261, 300]],
    ],
    [
      [[149, 300], [149, 307], [150, 317], [149, 329], [150, 337], [153, 345], [159, 354], [167, 361], [175, 362], [180, 358], [181, 351], [178, 346], [178, 337], [180, 327], [186, 321], [188, 316], [186, 311], [190, 307], [200, 308], [216, 300]],
      [[232, 300], [229, 305], [223, 315], [222, 323], [225, 333], [228, 345], [229, 355], [230, 363], [232, 365], [233, 373], [230, 373], [227, 381], [225, 391], [223, 397], [222, 405], [223, 411], [232, 414], [240, 414], [248, 418], [258, 421], [270, 421], [282, 419], [289, 413], [289, 408], [287, 404], [280, 402], [276, 398], [272, 393], [267, 386], [262, 380], [257, 372], [252, 371], [252, 364], [253, 355], [254, 345], [256, 329], [258, 315], [262, 300]],
    ],
    [
      [[157, 300], [155, 307], [157, 317], [162, 325], [163, 333], [164, 341], [168, 350], [176, 358], [184, 362], [192, 362], [197, 357], [197, 351], [194, 347], [193, 339], [194, 329], [198, 320], [200, 315], [198, 311], [200, 308], [203, 308], [210, 309], [219, 304], [224, 300]],
      [[226, 300], [221, 305], [216, 314], [214, 323], [214, 335], [214, 349], [214, 357], [215, 362], [216, 371], [213, 370], [210, 373], [208, 383], [206, 391], [203, 396], [202, 403], [204, 411], [214, 413], [224, 414], [232, 419], [244, 422], [260, 422], [270, 419], [273, 411], [271, 405], [264, 403], [259, 397], [254, 389], [249, 381], [242, 372], [236, 371], [236, 363], [238, 362], [239, 353], [243, 339], [247, 325], [253, 311], [257, 300]],
    ],
    [
      [[207, 300], [203, 303], [198, 304], [194, 308], [190, 308], [183, 309], [178, 314], [178, 323], [181, 329], [187, 336], [191, 343], [194, 353], [198, 362], [201, 364], [200, 370], [197, 370], [193, 375], [192, 385], [189, 391], [187, 397], [187, 405], [191, 411], [200, 413], [208, 412], [216, 417], [226, 421], [242, 422], [254, 420], [260, 414], [260, 408], [256, 403], [249, 402], [243, 395], [237, 387], [231, 379], [226, 372], [222, 371], [222, 363], [226, 362], [226, 353], [229, 343], [233, 331], [238, 319], [242, 307], [245, 304], [256, 300]],
    ],
    [
      [[181, 300], [176, 304], [175, 311], [176, 321], [180, 329], [181, 339], [183, 349], [188, 358], [195, 364], [196, 364], [193, 366], [189, 369], [188, 379], [186, 385], [183, 390], [182, 397], [185, 404], [194, 407], [202, 407], [210, 413], [220, 417], [232, 418], [244, 414], [249, 407], [249, 402], [244, 400], [239, 398], [233, 390], [228, 382], [223, 373], [219, 368], [217, 368], [217, 361], [220, 360], [221, 351], [223, 341], [228, 329], [235, 317], [240, 307], [244, 303], [254, 300]],
    ],
  ],
  idle: Array.from({ length: FRAMES }, () => [
    [[171, 333], [171, 339], [166, 341], [165, 347], [162, 354], [160, 361], [159, 368], [161, 374], [168, 377], [170, 383], [177, 390], [188, 394], [199, 395], [208, 392], [209, 384], [207, 378], [202, 371], [198, 361], [196, 352], [194, 346], [192, 344], [192, 333]],
    [[236, 322], [235, 331], [232, 332], [232, 341], [229, 349], [227, 355], [228, 363], [238, 365], [248, 366], [255, 371], [266, 373], [280, 373], [291, 368], [292, 362], [290, 357], [284, 356], [279, 352], [275, 347], [270, 341], [267, 336], [261, 332], [258, 329], [256, 329], [256, 322]],
  ]),
};
/** Dark brown trousers against the ring's blue, gold and white, down to where her ankles start. */
const LEGS = (x, y, r, g, b) => y < 338 && x > 160 && x < 270 && r > b + 3 && 0.3 * r + 0.59 * g + 0.11 * b < 118;

/**
 * The two who walk the map. ring: the painted ring and its glow, in frame coordinates (each look's
 * sheets paint it in about the same place). floor: nothing of them is lower, but the ring's bottom
 * edge is. haze: the sheet's frames sit in a white haze. pale: in front of a grey backdrop (see
 * dropBackdrop).
 */
const LOOKS = {
  hero: {
    ring: inEllipse(218, 362, 168, 86),
    floor: 405,
    walk: { file: 'Map hero - walking.png', keep: HERO_KEEP.walk },
    idle: { file: 'Map hero - idle.png', keep: HERO_KEEP.idle, haze: true },
  },
  heroine: {
    ring: inEllipse(214, 370, 178, 90),
    floor: 424,
    walk: { file: 'Map heroine - walking.png', keep: HEROINE_KEEP.walk },
    idle: { file: 'Map heroine - idle.png', keep: HEROINE_KEEP.idle, legs: LEGS, haze: true, pale: (y) => y < 128 || (y > 230 && y < 300) },
  },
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
  const w = sheet.width / COLS;
  const h = sheet.height / (FRAMES / COLS);
  return crop(sheet, Math.round((f % COLS) * w), Math.round(Math.floor(f / COLS) * h), Math.floor(w), Math.floor(h));
}

/**
 * Takes away a pale, slowly changing backdrop: fits its shade over the frame, clears what matches
 * it from the edges in and in every gap (an elbow, a curl), and turns the soft edges next to it
 * see-through, without its color in them. `pale(y)`: rows where nothing of the hero is pale next to
 * it, so what's left of it between the curls and the legs goes too.
 */
function dropBackdrop(img, pale) {
  const { width: w, height: h, data } = img;
  const n = w * h;
  const paper = (o) => Math.max(data[o], data[o + 1], data[o + 2]) - Math.min(data[o], data[o + 1], data[o + 2]) <= 16 && data[o + 1] > 200;
  // The shade as a curved plane in x and y, by least squares over the pixels that look like it.
  const terms = (x, y) => [1, x / w, y / h, (x / w) ** 2, (x * y) / n, (y / h) ** 2];
  const A = Array.from({ length: 6 }, () => new Float64Array(9));
  for (let y = 0; y < h; y += 3) {
    for (let x = 0; x < w; x += 3) {
      const o = (y * w + x) * 4;
      if (!paper(o)) continue;
      const t = terms(x, y);
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j < 6; j++) A[i][j] += t[i] * t[j];
        for (let c = 0; c < 3; c++) A[i][6 + c] += t[i] * data[o + c];
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    const p = A[i][i];
    for (let j = 0; j < 9; j++) A[i][j] /= p;
    for (let k = 0; k < 6; k++) {
      if (k === i) continue;
      const m = A[k][i];
      for (let j = 0; j < 9; j++) A[k][j] -= m * A[i][j];
    }
  }
  const shade = (x, y) => {
    const t = terms(x, y);
    return [6, 7, 8].map((c) => t.reduce((sum, v, i) => sum + v * A[i][c], 0));
  };
  const off = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    const s = shade(p % w, Math.floor(p / w));
    off[p] = Math.max(...s.map((v, c) => Math.abs(data[p * 4 + c] - v)));
  }
  // Patches that match: the backdrop itself, and gaps of some size. An eye or a tooth is smaller.
  const bg = new Uint8Array(n);
  const seen = new Uint8Array(n);
  const around = (p) => [p % w > 0 ? p - 1 : -1, p % w < w - 1 ? p + 1 : -1, p - w, p + w < n ? p + w : -1].filter((q) => q >= 0);
  for (let start = 0; start < n; start++) {
    if (seen[start] || off[start] > 12) continue;
    const patch = [start];
    seen[start] = 1;
    for (let i = 0; i < patch.length; i++) {
      for (const q of around(patch[i])) {
        if (seen[q] || off[q] > 12) continue;
        seen[q] = 1;
        patch.push(q);
      }
    }
    if (patch.length >= 14) for (const p of patch) bg[p] = 1;
  }
  const washed = (p) => {
    const [cr, cg, cb] = data.subarray(p * 4, p * 4 + 3);
    return pale(Math.floor(p / w)) && Math.min(cr, cg, cb) > 165 && Math.max(cr, cg, cb) - Math.min(cr, cg, cb) < 45;
  };
  const next = [];
  for (let p = 0; p < n; p++) if (bg[p]) next.push(p);
  for (let i = 0; i < next.length; i++) {
    for (const q of around(next[i])) {
      if (bg[q] || !washed(q)) continue;
      bg[q] = 1;
      next.push(q);
    }
  }
  const out = { ...img, data: Buffer.from(data) };
  for (let p = 0; p < n; p++) {
    const o = p * 4;
    if (bg[p]) {
      out.data[o] = out.data[o + 1] = out.data[o + 2] = out.data[o + 3] = 0;
      continue;
    }
    // Next to the backdrop: as see-through as it is close to it, against the solid paint nearby.
    const x = p % w;
    const y = Math.floor(p / w);
    let near = false;
    let solid = off[p];
    for (let j = -3; j <= 3; j++) {
      for (let i = -3; i <= 3; i++) {
        if (x + i < 0 || x + i >= w || y + j < 0 || y + j >= h) continue;
        const q = p + j * w + i;
        if (bg[q]) near ||= Math.abs(i) <= 2 && Math.abs(j) <= 2;
        else solid = Math.max(solid, off[q]);
      }
    }
    if (!near) continue;
    const a = clamp01(off[p] / (solid * 0.85));
    const s = shade(x, y);
    for (let c = 0; c < 3; c++) out.data[o + c] = Math.max(0, Math.min(255, Math.round(s[c] + (data[o + c] - s[c]) / Math.max(a, 0.05))));
    out.data[o + 3] = Math.round(255 * a);
  }
  return out;
}

/**
 * Clears the ring, its glow and (with `haze`) the white haze; returns the frame and the center of
 * its painted ring.
 */
function clean(img, { keep: polys, haze, legs }, { ring: inRing, floor }) {
  const keep = polys.map(inPolygon);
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
      const ring = inRing(x, y) && !keep.some((inside) => inside(x, y)) && !legs?.(x, y, r, g, b);
      // The ring itself, as painted: remember where it is, to find its center.
      if (ring && y >= CUT_Y && a > 200) {
        rx0 = Math.min(rx0, x);
        rx1 = Math.max(rx1, x);
        ry0 = Math.min(ry0, y);
        ry1 = Math.max(ry1, y);
      }
      if (y > floor) {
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
        // hero's is that low but his shoes (keep). The walking frames lift a shoe up here.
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

const dir = join(root, 'assets', 'map');
const sprites = {};
for (const [look, spec] of Object.entries(LOOKS)) {
  const sheets = {};
  for (const name of ['walk', 'idle']) {
    const sheet = source(spec[name].file);
    const frames = Array.from({ length: FRAMES }, (_, f) => {
      const frame = frameOf(sheet, f);
      return clean(spec[name].pale ? dropBackdrop(frame, spec[name].pale) : frame, { ...spec[name], keep: spec[name].keep[f] }, spec);
    });
    console.log(`${look} ${name}: ring centers ${frames.map((c) => c.center.map(Math.round).join(',')).join('  ')}`);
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
  console.log(`${look}: frame ${W} × ${H} px, feet at (${half}, ${top}); ${frameW} × ${FRAME_H} dp`);

  for (const [name, frames] of Object.entries(sheets)) {
    const strip = blank(W * FRAMES, H);
    frames.forEach(({ img, center }, f) => {
      const box = place(img, center, W, H, [half, top]);
      for (let y = 0; y < H; y++) box.data.copy(strip.data, (y * strip.width + f * W) * 4, y * W * 4, (y + 1) * W * 4);
    });
    write(dir, `${look}-${name}`, strip, frameW * FRAMES, FRAME_H);
  }
  sprites[look] = `{ width: ${frameW}, height: ${FRAME_H}, feetY: ${(top / H).toFixed(4)} }`;
}

const circle = trim(source('Map hero - compass circle.png'), { min: 24, pad: 2 });
const circleH = Math.round((CIRCLE_W * circle.height) / circle.width);
write(dir, 'hero-compass', circle, CIRCLE_W, circleH);

writeFileSync(
  join(root, 'src', 'lib', 'heroSprites.generated.ts'),
  `// Written by scripts/cut-hero-marker.mjs. Don't edit: change the script and run it again.

/** Frames in each strip (assets/map/hero-walk.png and the others), side by side. */
export const HERO_FRAMES = ${FRAMES};
/**
 * One frame's size at 1x, in dp (a strip is HERO_FRAMES frames wide), and how far down the feet
 * stand in it, as a share of its height. Across, they're on the center line.
 */
export const HERO_FRAME = {
${Object.entries(sprites).map(([look, frame]) => `  ${look}: ${frame},\n`).join('')}} as const;
/** The compass circle's size at 1x (assets/map/hero-compass.png), in dp. */
export const HERO_COMPASS = { width: ${CIRCLE_W}, height: ${circleH} } as const;
`,
);
console.log('Wrote the hero, the heroine and their circle to assets/map/, and src/lib/heroSprites.generated.ts');
