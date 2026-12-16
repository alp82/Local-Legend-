// Paints the "?" that floats over a new player's first mines in the Mist (docs/map-reveal.md):
//   assets/map/mystery-mark.png  a gold question mark with a dark ink outline and a soft shadow
// The map pulses a glow under it (MysteryLayer in components/map-layers.tsx). The shape is drawn
// from distance functions (an arc, two strokes and a dot), 4 × 4 samples a pixel.
// Built-in modules only. Run from mobile/:
//   node scripts/generate-mystery-mark.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { blank, writePng } from './png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'assets', 'map', 'mystery-mark.png');

const W = 160;
const H = 200;
const SS = 4;

// The glyph, in pixels (y down). The hook is an arc around (CX, CY) from ARC_FROM to ARC_TO
// degrees (counterclockwise, 0 = east, y up), then a stroke in to the stem and the stem down.
const CX = 80;
const CY = 66;
const R = 40;
const STROKE = 28;
const ARC_FROM = -45;
const ARC_TO = 195;
const STEM_TOP = [80, 116];
const STEM_BOTTOM = [80, 126];
const DOT = [80, 164];
const DOT_R = 17;
const OUTLINE = 7;
const SHADOW_DY = 5;
const SHADOW_BLUR = 9;

const INK = [42, 26, 12];
const TOP = [255, 240, 184];
const BOTTOM = [227, 155, 37];
const RIM = [176, 110, 22];

const rad = (d) => (d * Math.PI) / 180;
const arcEnd = (deg) => [CX + R * Math.cos(rad(deg)), CY - R * Math.sin(rad(deg))];
const A = arcEnd(ARC_FROM);
const B = arcEnd(ARC_TO);

function segment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Signed distance to the glyph's edge: below 0 inside. */
function glyph(px, py) {
  let a = Math.atan2(-(py - CY), px - CX) * (180 / Math.PI);
  if (a < ARC_FROM) a += 360;
  const arc = a <= ARC_TO ? Math.abs(Math.hypot(px - CX, py - CY) - R) : Math.min(Math.hypot(px - A[0], py - A[1]), Math.hypot(px - B[0], py - B[1]));
  const strokes = Math.min(arc, segment(px, py, A, STEM_TOP), segment(px, py, STEM_TOP, STEM_BOTTOM)) - STROKE / 2;
  const dot = Math.hypot(px - DOT[0], py - DOT[1]) - DOT_R;
  return Math.min(strokes, dot);
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp01 = (t) => Math.max(0, Math.min(1, t));

/** The color and alpha of one sample, straight (not premultiplied). */
function sample(x, y) {
  const d = glyph(x, y);
  if (d < 0) {
    // gold, lighter at the top, darker along the inside of the outline
    const body = mix(TOP, BOTTOM, clamp01((y - 10) / 175));
    return [...mix(body, RIM, clamp01((d + 5) / 5) * 0.8), 1];
  }
  if (d < OUTLINE) return [...INK, 1];
  const s = glyph(x, y - SHADOW_DY) - OUTLINE;
  return [...INK, 0.45 * clamp01(1 - s / SHADOW_BLUR)];
}

const img = blank(W, H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const [cr, cg, cb, ca] = sample(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS);
        r += cr * ca;
        g += cg * ca;
        b += cb * ca;
        a += ca;
      }
    }
    const i = (y * W + x) * 4;
    img.data[i] = a > 0 ? Math.round(r / a) : 0;
    img.data[i + 1] = a > 0 ? Math.round(g / a) : 0;
    img.data[i + 2] = a > 0 ? Math.round(b / a) : 0;
    img.data[i + 3] = Math.round((a / (SS * SS)) * 255);
  }
}
writeFileSync(out, writePng(img));
console.log(`${out} (${W} × ${H})`);
