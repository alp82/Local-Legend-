// Cuts the lair and chest screens' art (docs/art.md, "Lair screens") from the three concepts in
// UI Assets/, 941 × 1672, into assets/lair/. Run from mobile/ after changing them:
//   node scripts/cut-lair-art.mjs
//   card-hero: the lair in its mountains, the top of a camp's card (components/camp-card.tsx);
//   victory-hero: the lair in golden light under the green "Victory!" ribbon and its laurels,
//     the top of a won battle's report (components/march-report.tsx);
//   chest: the open treasure chest on its gold, above Claim Spoils;
//   chest-hero: the hidden chest overgrown with ivy, the top of a cache's card (components/cache-card.tsx);
//   icon-attack, icon-defense, icon-vs, icon-xp: green swords, a steel shield, the VS shield and
//     the XP star.
// The concepts' crossed-out parts (a close button, a second ribbon) are painted over here.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { root, source, write, writePicture } from './art-io.mjs';
import { crop, cutNavy, square, trim } from './png.mjs';

const dir = join(root, 'assets', 'lair');
mkdirSync(dir, { recursive: true });

const CARD = 'Example - lair card.png';
const VICTORY = 'Example - lair victory.png';
const CHEST = 'Example - chest card.png';
/** Concept pixels per dp: the concepts' cards are about 850 px across a 360 dp card. */
const PX_PER_DP = 2.35;
const dp = (px) => Math.round(px / PX_PER_DP);

const clamp01 = (t) => Math.max(0, Math.min(1, t));

/**
 * Paints over a crossed-out scribble: the dark ink inside `box` is replaced with the painting
 * `dx` px to the side, feathered in, so the sky and mountains carry on under it.
 */
function unscribble(img, [x0, y0, w, h], dx) {
  const out = { ...img, data: Buffer.from(img.data) };
  const ink = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = ((y0 + y) * img.width + x0 + x) * 4;
      const lum = 0.3 * img.data[o] + 0.59 * img.data[o + 1] + 0.11 * img.data[o + 2];
      ink[y * w + x] = lum < 34 ? 1 : 0;
    }
  }
  // Grow the ink so its soft edge goes too, and feather the patch in.
  const R = 7;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let near = R + 1;
      for (let j = -R; j <= R; j++) {
        for (let i = -R; i <= R; i++) {
          const xx = x + i;
          const yy = y + j;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h && ink[yy * w + xx]) near = Math.min(near, Math.hypot(i, j));
        }
      }
      const k = clamp01((R + 1 - near) / 4);
      if (!k) continue;
      const o = ((y0 + y) * img.width + x0 + x) * 4;
      const s = ((y0 + y) * img.width + x0 + x + dx) * 4;
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(img.data[o + c] * (1 - k) + img.data[s + c] * k);
    }
  }
  return out;
}

/** The cards' navy, which the art fades into at its edges (camp-card.tsx and march-report.tsx). */
const NAVY = [15, 34, 54];

/** Fills a box with the navy, feathered over `soft` px at its left and right ends. */
function navyOver(img, [x0, y0, w, h], soft) {
  const out = { ...img, data: Buffer.from(img.data) };
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const k = clamp01(Math.min(x - x0, x0 + w - 1 - x) / soft);
      const o = (y * img.width + x) * 4;
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(img.data[o + c] * (1 - k) + NAVY[c] * k);
    }
  }
  return out;
}

/**
 * Paints over a round button: each row inside the circle takes the color just left of it, with a
 * little noise so the patch has the background's grain, feathered in at the circle's edge.
 */
function unbutton(img, cx, cy, r) {
  const out = { ...img, data: Buffer.from(img.data) };
  for (let y = Math.floor(cy - r - 4); y <= cy + r + 4; y++) {
    const left = (y * img.width + Math.floor(cx - r - 8)) * 4;
    for (let x = Math.floor(cx - r - 4); x <= cx + r + 4; x++) {
      const k = clamp01((r + 4 - Math.hypot(x - cx, y - cy)) / 5);
      if (!k) continue;
      const o = (y * img.width + x) * 4;
      const grain = ((x * 7 + y * 13) % 5) - 2;
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(img.data[o + c] * (1 - k) + (img.data[left + c] + grain) * k);
    }
  }
  return out;
}

/** Fades the picture into the navy over the given px at each edge: [top, right, bottom, left]. */
function fadeEdges(img, [top, right, bottom, left]) {
  const out = { ...img, data: Buffer.from(img.data) };
  const ease = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const k = Math.min(
        top ? clamp01(y / top) : 1,
        bottom ? clamp01((img.height - 1 - y) / bottom) : 1,
        left ? clamp01(x / left) : 1,
        right ? clamp01((img.width - 1 - x) / right) : 1,
      );
      if (k >= 1) continue;
      const e = ease(k);
      const o = (y * img.width + x) * 4;
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(img.data[o + c] * e + NAVY[c] * (1 - e));
    }
  }
  return out;
}

// The card's top: its painting, x 50–891, from the top of the frame to where it fades to navy.
{
  const card = unscribble(source(CARD), [770, 52, 130, 110], -120);
  const hero = fadeEdges(crop(card, 50, 72, 842, 318), [0, 0, 60, 0]);
  await writePicture(dir, 'card-hero', hero, dp(842), dp(318), 88);
}

// The report's top: the painting and the ribbon with its laurels, without the red plate under it.
{
  let v = unscribble(source(VICTORY), [780, 55, 125, 125], -130);
  v = navyOver(v, [206, 457, 530, 78], 14);
  const hero = fadeEdges(crop(v, 50, 72, 842, 462), [0, 0, 34, 0]);
  await writePicture(dir, 'victory-hero', hero, dp(842), dp(462), 88);
}

// The chest on its gold, between the spoils and the button.
{
  const chest = fadeEdges(crop(source(VICTORY), 50, 1222, 842, 178), [40, 90, 26, 90]);
  await writePicture(dir, 'chest', chest, dp(842), dp(178), 86);
}

// The chest card's top: the overgrown chest, inside the frame, without the close button.
{
  const c = unbutton(source(CHEST), 821, 281, 40);
  const hero = fadeEdges(crop(c, 76, 238, 790, 344), [18, 40, 70, 40]);
  await writePicture(dir, 'chest-hero', hero, dp(790), dp(344), 88);
}

const ICONS = {
  'icon-attack': [VICTORY, 156, 666, 74, 78],
  'icon-defense': [VICTORY, 596, 660, 78, 90],
  'icon-vs': [VICTORY, 430, 650, 96, 106],
  'icon-xp': [VICTORY, 680, 1040, 150, 120],
};
for (const [name, [file, x, y, w, h]] of Object.entries(ICONS)) {
  const icon = square(trim(cutNavy(crop(source(file), x, y, w, h))));
  write(dir, name, icon, dp(icon.width), dp(icon.width));
}
console.log('lair/card-hero, victory-hero, chest, chest-hero, icon-*');
