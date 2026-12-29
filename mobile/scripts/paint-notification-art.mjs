// Paints the pictures on the reminders (docs/reminders.md) from the paintings in UI Assets/, into
// assets/notifications/, 512 px square. Android shows one beside the text at about 48 dp, an iPhone as
// a small square and in full when the notification is opened up, so each is one big thing in light.
// Run from mobile/ after changing a painting:
//   node scripts/paint-notification-art.mjs
//   <boss>: its face, in red light; boss: all four, for a weekend whose boss isn't known yet;
//   chest, lair, castle: for the walk reminders.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import Jimp from 'jimp-compact';

import { root, source } from './art-io.mjs';
import { blank, crop, cutWhite, enlarge, over, resize, trim } from './png.mjs';

const S = 512;
const dir = join(root, 'assets', 'notifications');
mkdirSync(dir, { recursive: true });

const clamp01 = (t) => Math.max(0, Math.min(1, t));
const smoothstep = (a, b, t) => {
  const x = clamp01((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);

const fit = (img, w, h) => (w > img.width ? enlarge(img, w, h) : resize(img, w, h));

/** Changes every pixel with fn(rgb, u, v) → rgb, u and v from the middle, -1 to 1. */
function shaded(img, fn) {
  const out = { ...img, data: Buffer.from(img.data) };
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const o = (y * img.width + x) * 4;
      const c = fn([out.data[o], out.data[o + 1], out.data[o + 2]], (2 * x + 1) / img.width - 1, (2 * y + 1) / img.height - 1);
      for (let k = 0; k < 3; k++) out.data[o + k] = Math.round(Math.max(0, Math.min(255, c[k])));
      out.data[o + 3] = 255;
    }
  }
  return out;
}

/** Light behind something: rays turning out of a glow, over a dark sky. */
function lit(dark, glow, core, rays = 14) {
  return shaded(blank(S, S), (_, u, v) => {
    const r = Math.hypot(u, v + 0.05);
    const ray = 0.5 + 0.5 * Math.cos(Math.atan2(v + 0.05, u) * rays);
    const c = mix(dark, glow, clamp01((1 - smoothstep(0.1, 1.3, r)) * (0.62 + 0.38 * smoothstep(0.3, 0.8, ray))));
    return mix(c, core, 0.75 * (1 - smoothstep(0, 0.75, r)));
  });
}

/** Something cut out, standing in the middle of a picture, `size` of it wide, with its shadow under it. */
function standing(back, cut, size, dy = 0) {
  const t = trim(cut);
  const k = (S * size) / Math.max(t.width, t.height);
  const img = fit(t, Math.round(t.width * k), Math.round(t.height * k));
  const layer = blank(S, S);
  const [x0, y0] = [Math.round((S - img.width) / 2), Math.round((S - img.height) / 2 + dy * S)];
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const [xx, yy] = [x + x0, y + y0];
      if (xx >= 0 && yy >= 0 && xx < S && yy < S) img.data.copy(layer.data, (yy * S + xx) * 4, (y * img.width + x) * 4, (y * img.width + x) * 4 + 4);
    }
  }
  const foot = (2 * (y0 + img.height * 0.9)) / S - 1;
  const ground = shaded(back, (c, u, v) => mix(c, [6, 8, 16], 0.7 * (1 - smoothstep(0.3, 1, Math.hypot(u / 0.95, (v - foot) / 0.3)))));
  return over(ground, layer);
}

/** Darker toward the corners. */
const vignette = (img, to, k = 0.75) => shaded(img, (c, u, v) => mix(c, to, k * smoothstep(0.75, 1.4, Math.hypot(u, v))));

async function save(name, img) {
  const jpg = await new Jimp({ data: img.data, width: S, height: S }).quality(84).getBufferAsync(Jimp.MIME_JPEG);
  writeFileSync(join(dir, `${name}.jpg`), jpg);
  console.log(`notifications/${name}.jpg ${Math.round(jpg.length / 1024)} KB`);
}

const MONSTERS = source('Camp - Lair monsters.png');
/** Each boss's square in the painting: corner and size. */
const FACES = { brute: [330, 0, 400], goblin: [975, 345, 400], shaman: [700, 20, 380], elder: [240, 430, 400] };
for (const [boss, [x, y, size]] of Object.entries(FACES)) {
  const face = fit(crop(MONSTERS, x, y, size, size), S, S);
  await save(boss, vignette(shaded(face, (c) => c.map((v) => 128 + (v * 1.12 - 128) * 1.08)), [70, 6, 4], 0.85));
}
await save('boss', vignette(fit(crop(MONSTERS, 200, 0, 1086, 1086), S, S), [70, 6, 4], 0.85));
await save('chest', vignette(standing(lit([26, 26, 44], [196, 132, 40], [255, 224, 130]), source('Cache - Hidden chest.png'), 1.02), [6, 10, 24]));
await save('lair', vignette(standing(lit([30, 10, 20], [168, 36, 26], [255, 120, 60], 10), source('Camp - Monster lair.png'), 1.04), [10, 4, 10]));
await save('castle', vignette(standing(lit([24, 40, 92], [92, 116, 190], [255, 224, 160], 16), cutWhite(source('Castle 3.png')), 0.95), [10, 18, 48]));
