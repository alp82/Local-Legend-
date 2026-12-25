// Paints what the player sees while the game starts (docs/art.md, "Loading"):
//   assets/loading/loading.jpg: three heroes on the terrace with the castle behind them, 1080 ×
//     2340, with quiet navy at the top for the game's name and at the bottom for the bar
//     (components/loading-screen.tsx);
//   assets/loading/fade.png: that navy fading in from nothing, stretched behind the tip and the bar
//     on short and wide screens, which cut the painting's own quiet bottom off;
//   assets/images/splash-icon.png: the app icon's king in a round gold frame, for the phone's own
//     splash before the game has loaded. Android cuts that picture to a circle, so it is one.
//     Changing it changes the app's fingerprint: players need a new build (docs/deploy.md).
// Run from mobile/ after changing the paintings: node scripts/paint-loading-art.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import Jimp from 'jimp-compact';

import { root, source } from './art-io.mjs';
import { blank, enlarge, readPng, resize, trim, writePng } from './png.mjs';

/** The splash's and the cards' navy (app.json). */
const NAVY = [11, 27, 49];
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

{
  const W = 1080;
  const H = 2340;
  /** Where the landscape starts: the sky above it fades up into the navy. */
  const TOP = 190;
  const bg = source('Profile - background.png');
  const land = enlarge(bg, W, Math.round((bg.height * W) / bg.width));
  const img = { width: W, height: H, data: Buffer.alloc(W * H * 4, 255) };
  const set = (o, c) => {
    for (let i = 0; i < 3; i++) img.data[o + i] = Math.max(0, Math.min(255, Math.round(c[i])));
  };
  for (let y = 0; y < H; y++) {
    const from = Math.max(0, Math.min(land.height - 1, y - TOP));
    for (let x = 0; x < W; x++) {
      const s = (from * W + x) * 4;
      set((y * W + x) * 4, [land.data[s], land.data[s + 1], land.data[s + 2]]);
    }
  }

  const stand = (name, cx, foot, fh) => {
    const figure = trim(source(name), { min: 40 });
    const fw = Math.round((figure.width * fh) / figure.height);
    const f = resize(figure, fw, fh);
    // A soft shadow on the stones.
    const [rx, ry] = [fw * 0.42, fh * 0.05];
    for (let y = Math.floor(foot - ry * 2); y < foot + ry; y++) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(W, cx + rx); x++) {
        const d = Math.hypot((x - cx) / rx, (y - foot + ry * 0.6) / ry);
        if (d >= 1) continue;
        const o = (y * W + x) * 4;
        set(o, [0, 1, 2].map((i) => img.data[o + i] * (1 - 0.55 * (1 - d * d))));
      }
    }
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const X = Math.round(cx - fw / 2) + x;
        if (X < 0 || X >= W) continue;
        const s = (y * fw + x) * 4;
        const a = f.data[s + 3] / 255;
        if (a < 0.03) continue;
        const o = ((foot - fh + y) * W + X) * 4;
        set(o, [0, 1, 2].map((i) => img.data[o + i] * (1 - a) + f.data[s + i] * a));
      }
    }
  };
  // The two behind stand higher, so nothing covers their faces.
  stand('Hero - Warden.png', 232, 1590, 880);
  stand('Hero - Pathfinder.png', 828, 1590, 880);
  stand('Hero - Warlord.png', 540, 1790, 950);

  for (let y = 0; y < H; y++) {
    // Night at the top and the bottom, day in the middle.
    const k = Math.max(1 - smooth(120, 760, y) * 0.55 - smooth(560, 860, y) * 0.45, smooth(1640, 2020, y));
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      set(o, [0, 1, 2].map((i) => img.data[o + i] + (NAVY[i] - img.data[o + i]) * k));
    }
  }
  const dir = join(root, 'assets', 'loading');
  mkdirSync(dir, { recursive: true });
  const jpg = await new Jimp({ data: img.data, width: W, height: H }).quality(84).getBufferAsync(Jimp.MIME_JPEG);
  writeFileSync(join(dir, 'loading.jpg'), jpg);
  console.log(`loading/loading.jpg: ${Math.round(jpg.length / 1024)} KB`);

  const fade = blank(4, 128);
  for (let y = 0; y < fade.height; y++) {
    for (let x = 0; x < fade.width; x++) fade.data.set([...NAVY, Math.round(235 * smooth(0, 70, y))], (y * fade.width + x) * 4);
  }
  writeFileSync(join(dir, 'fade.png'), writePng(fade));
}

{
  /** In the icon: the middle of the circle, and its radius. */
  const [CX, CY, R] = [440, 352, 352];
  const N = 1024;
  const RING = 34;
  const r = N / 2 - RING;
  const icon = readPng(readFileSync(join(root, 'assets', 'images', 'icon.png')));
  const out = { width: N, height: N, data: Buffer.alloc(N * N * 4) };
  const big = enlarge(icon, Math.round((icon.width * r) / R), Math.round((icon.height * r) / R));
  const k = r / R;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const [dx, dy] = [x + 0.5 - N / 2, y + 0.5 - N / 2];
      const d = Math.hypot(dx, dy);
      const alpha = clamp01(N / 2 - d);
      if (!alpha) continue;
      const o = (y * N + x) * 4;
      const sx = Math.max(0, Math.min(big.width - 1, Math.round(CX * k + dx)));
      const sy = Math.max(0, Math.min(big.height - 1, Math.round(CY * k + dy)));
      const s = (sy * big.width + sx) * 4;
      // The ring: gold, lit from the top left, between two dark lines.
      const t = (d - r) / RING;
      const lit = 0.5 - 0.5 * ((dx + dy) / (d * Math.SQRT2));
      const round = Math.sin(clamp01(t) * Math.PI);
      const gold = [150 + 105 * lit * round + 30 * round, 100 + 105 * lit * round + 20 * round, 30 + 80 * lit * round];
      const line = Math.max(1 - Math.abs(d - r) / 4, 1 - (N / 2 - d) / 5, 0);
      const inRing = clamp01(d - r + 0.5);
      for (let i = 0; i < 3; i++) {
        const v = big.data[s + i] * (1 - inRing) + gold[i] * inRing;
        out.data[o + i] = Math.max(0, Math.min(255, Math.round(v + ([58, 34, 8][i] - v) * clamp01(line) * 0.85)));
      }
      out.data[o + 3] = Math.round(alpha * 255);
    }
  }
  writeFileSync(join(root, 'assets', 'images', 'splash-icon.png'), writePng(out));
  console.log('images/splash-icon.png: 1024 × 1024');
}
