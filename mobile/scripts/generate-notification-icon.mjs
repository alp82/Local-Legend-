// Draws assets/images/notification-icon.png: the running shoe in plain white, for Android's status
// bar and the corner of a notification (app.json, expo-notifications). Android paints the picture in
// one color from its transparency alone, and as small as 24 dp, so it's the shoe's shape without the
// speed lines, with only its white trim and laces cut out. Run from mobile/, after
// generate-hud-art.mjs:
//   node scripts/generate-notification-icon.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { root } from './art-io.mjs';
import { blank, readPng, resize, square, trim, writePng } from './png.mjs';

const SIZE = 96;
const MARGIN = 4;

const shoe = readPng(readFileSync(join(root, 'assets', 'hud', 'running-shoe@3x.png')));

// The shoe is the piece in the middle of the picture, right of its heel: one of the speed lines
// touches it there.
const { width: w, height: h } = shoe;
const heel = Math.round(w * 0.252);
const kept = new Uint8Array(w * h);
const queue = [(h >> 1) * w + Math.round(w * 0.6)];
while (queue.length > 0) {
  const p = queue.pop();
  if (kept[p] || shoe.data[p * 4 + 3] < 40) continue;
  kept[p] = 1;
  const x = p % w;
  if (x > heel) queue.push(p - 1);
  if (x < w - 1) queue.push(p + 1);
  if (p >= w) queue.push(p - w);
  if (p < w * (h - 1)) queue.push(p + w);
}

for (let i = 0; i < shoe.data.length; i += 4) {
  // White is the only color with much of its weakest channel.
  const least = Math.min(shoe.data[i], shoe.data[i + 1], shoe.data[i + 2]);
  const solid = kept[i / 4] ? 1 - Math.max(0, Math.min(1, (least - 185) / 40)) : 0;
  shoe.data.fill(255, i, i + 3);
  shoe.data[i + 3] = Math.round(shoe.data[i + 3] * solid);
}

const inner = SIZE - 2 * MARGIN;
const small = resize(square(trim(shoe, { pad: 0 })), inner, inner);
const icon = blank(SIZE, SIZE);
for (let y = 0; y < inner; y++) small.data.copy(icon.data, ((y + MARGIN) * SIZE + MARGIN) * 4, y * inner * 4, (y + 1) * inner * 4);
for (let i = 0; i < icon.data.length; i += 4) icon.data.fill(255, i, i + 3);

writeFileSync(join(root, 'assets', 'images', 'notification-icon.png'), writePng(icon));
