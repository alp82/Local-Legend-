// Paints the sky above the kingdom scene (assets/kingdom/sky.jpg): the strip the Kingdom tab shows
// above the painting when it pushes the scene down to clear the top bar (app/(tabs)/kingdom.tsx).
// It carries on the painting's own top edge: each column starts from the painting's top rows,
// mirrored, so the join can't be seen, then fades up into a deeper blue with soft clouds, warm on
// the left where the sun is. Run from mobile/ after changing the scene:
//   node scripts/generate-kingdom-sky.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { root } from './art-io.mjs';

/** The scene's size, and the sky's height above it, in scene pixels. */
const SCENE_W = 941;
const SKY_H = 520;
/** How many of the painting's top rows are mirrored into the sky's foot. */
const JOIN = 56;
/** The color high in the sky, and the warm light on the left. */
const ZENITH = [92, 140, 214];
const SUN = [255, 236, 206];

const clamp01 = (t) => Math.max(0, Math.min(1, t));
const smoothstep = (a, b, t) => {
  const x = clamp01((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);

function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(u, v) {
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const fx = u - x0;
  const fy = v - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(x0, y0) + (hash(x0 + 1, y0) - hash(x0, y0)) * sx;
  const b = hash(x0, y0 + 1) + (hash(x0 + 1, y0 + 1) - hash(x0, y0 + 1)) * sx;
  return a + (b - a) * sy;
}
const fbm = (u, v) => noise(u, v) * 0.5 + noise(u * 2.1, v * 2.1) * 0.27 + noise(u * 4.3, v * 4.3) * 0.15 + noise(u * 8.7, v * 8.7) * 0.08;

const Jimp = (await import('jimp-compact')).default;
const scene = await Jimp.read(join(root, 'assets', 'kingdom', 'scene.jpg'));
const k = scene.bitmap.width / SCENE_W;
const at = (x, y) => {
  const px = Math.min(scene.bitmap.width - 1, Math.round(x * k));
  const py = Math.min(scene.bitmap.height - 1, Math.round(y * k));
  const o = (py * scene.bitmap.width + px) * 4;
  return [scene.bitmap.data[o], scene.bitmap.data[o + 1], scene.bitmap.data[o + 2]];
};
// The painting's horizon colors along its top, blurred wide, for the sky's lower half.
const top = [];
for (let x = 0; x < SCENE_W; x++) {
  const sum = [0, 0, 0];
  let n = 0;
  for (let dx = -60; dx <= 60; dx += 4) {
    for (let y = 0; y < 12; y += 3) {
      const c = at(Math.max(0, Math.min(SCENE_W - 1, x + dx)), y);
      for (let i = 0; i < 3; i++) sum[i] += c[i];
      n++;
    }
  }
  top.push(sum.map((s) => s / n));
}

const data = Buffer.alloc(SCENE_W * SKY_H * 4);
for (let y = 0; y < SKY_H; y++) {
  // d: how far above the painting's top edge.
  const d = SKY_H - y;
  const t = d / SKY_H;
  for (let x = 0; x < SCENE_W; x++) {
    const sunny = 1 - smoothstep(0, SCENE_W * 0.55, x);
    let c = mix(top[x], ZENITH, smoothstep(0, 1, Math.pow(t, 0.7)));
    // Soft clouds, thinning with height, stretched wide, lit warm on the sunny side.
    const n = fbm(x / 210, d / 90 + 7.3);
    const cloud = smoothstep(0.52, 0.78, n) * (1 - smoothstep(0.15, 0.9, t)) * 0.85;
    const shade = smoothstep(0.5, 0.85, fbm(x / 210 + 0.03, (d - 14) / 90 + 7.3));
    const white = mix([226, 232, 246], SUN, sunny * 0.8).map((v) => v * (0.9 + 0.1 * shade));
    c = mix(c, white, cloud);
    c = mix(c, SUN, sunny * 0.25 * (1 - t));
    // The foot: the painting's own top rows, mirrored, fading out.
    const w = 1 - smoothstep(0, JOIN, d);
    if (w > 0) c = mix(c, at(x, Math.min(JOIN, d)), w);
    const o = (y * SCENE_W + x) * 4;
    data[o] = Math.round(c[0]);
    data[o + 1] = Math.round(c[1]);
    data[o + 2] = Math.round(c[2]);
    data[o + 3] = 255;
  }
}

// One file at the scene's own size, like scene.jpg (jimp-compact comes with Expo's tooling).
const jpg = await new Jimp({ data, width: SCENE_W, height: SKY_H }).quality(82).getBufferAsync(Jimp.MIME_JPEG);
writeFileSync(join(root, 'assets', 'kingdom', 'sky.jpg'), jpg);
console.log(`kingdom/sky: ${SCENE_W} × ${SKY_H} scene px`);
