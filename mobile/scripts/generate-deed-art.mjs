// The art for the "Deed earned" card (components/deed-won.tsx), after UI Assets/Example - deed
// earned.png. Built-in modules only. Run from mobile/:
//   node scripts/generate-deed-art.mjs [--preview]
//
// Cut from the mockup (941 × 1672), each recolored for bronze, silver and gold:
// - laurel-<tier>: the left laurel branch beside the medal; the card mirrors it for the right.
// - ribbon-<tier>: the ribbon across the medal's foot, its lettering painted out (the app writes
//   the tier on it).
// - backdrop: the banners and mountains on the card's left, fading out to the right and the
//   bottom; the card mirrors it for the right.
// Drawn here:
// - rays: soft light rays, which the card turns slowly behind the medal.
// - glow: a round gold glow, which the card breathes behind the medal.
// - sparkle: a four-pointed star, which twinkles around the medal and marks the XP reward.
// - flake: a gold leaf, which drifts down the card.
// --preview also writes ../.preview/deed-art.png, everything on the card's navy.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { blank, crop, cutNavy, readPng, resize, writePng } from './png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'assets', 'deeds');
const mockup = readPng(readFileSync(join(root, '..', 'UI Assets', 'Example - deed earned.png')));

/** Mockup pixels per dp: the card draws the medal, laurels and ribbon at the mockup's layout, this much smaller. */
export const PX_PER_DP = 1.9;
/** The card's navy, as the mockup paints it. */
const NAVY = [15, 34, 54];

function write(name, img, w1, h1) {
  for (const scale of [1, 2, 3]) {
    const suffix = scale === 1 ? '' : `@${scale}x`;
    writeFileSync(join(out, `${name}${suffix}.png`), writePng(resize(img, Math.round(w1 * scale), Math.round(h1 * scale))));
  }
}

/** A copy with alpha set to 0 wherever keep(x, y) is false (in the image's own pixels). */
function mask(img, keep) {
  const data = Buffer.from(img.data);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (!keep(x, y)) data[(y * img.width + x) * 4 + 3] = 0;
  return { width: img.width, height: img.height, data };
}

const lerp = (a, b, t) => a + (b - a) * t;
/** Each tier's metal, dark to light, for recoloring the bronze art by its brightness. */
const METAL = {
  bronze: null,
  silver: [[46, 52, 64], [128, 138, 152], [214, 222, 232], [255, 255, 255]],
  gold: [[92, 58, 10], [196, 140, 30], [246, 206, 96], [255, 246, 200]],
};
function recolor(img, tier) {
  const ramp = METAL[tier];
  if (!ramp) return img;
  const data = Buffer.from(img.data);
  for (let p = 0; p < img.width * img.height; p++) {
    const o = p * 4;
    const l = Math.min(1, (0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]) / 235);
    const f = l * (ramp.length - 1);
    const i = Math.min(ramp.length - 2, Math.floor(f));
    for (let c = 0; c < 3; c++) data[o + c] = Math.round(lerp(ramp[i][c], ramp[i + 1][c], f - i));
  }
  return { width: img.width, height: img.height, data };
}

/** Paints over a box by blending, column by column, the rows just above and below it. */
function paintOut(img, x0, y0, x1, y1) {
  const data = Buffer.from(img.data);
  const w = img.width;
  for (let x = x0; x <= x1; x++) {
    const a = ((y0 - 1) * w + x) * 4;
    const b = ((y1 + 1) * w + x) * 4;
    for (let y = y0; y <= y1; y++) {
      const t = (y - y0 + 1) / (y1 - y0 + 2);
      const o = (y * w + x) * 4;
      for (let c = 0; c < 4; c++) data[o + c] = Math.round(lerp(data[a + c], data[b + c], t));
    }
  }
  return { width: img.width, height: img.height, data };
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const made = {};

// The medal in the mockup: center (470, 470), its ring about 104 px across the radius.
const MEDAL = { cx: 470, cy: 470, r: 117 };

// The left laurel: outside the ring and above the ribbon.
{
  const x0 = 312;
  const y0 = 400;
  const raw = crop(mockup, x0, y0, 100, 148);
  const kept = mask(raw, (x, y) => Math.hypot(x + x0 - MEDAL.cx, y + y0 - MEDAL.cy) > MEDAL.r && y + y0 < 546);
  // Not trimmed: the card places it by this box, (x0, y0) and its size, in the mockup's layout.
  const laurel = cutNavy(kept);
  for (const tier of ['bronze', 'silver', 'gold']) {
    made[`laurel-${tier}`] = recolor(laurel, tier);
    write(`laurel-${tier}`, made[`laurel-${tier}`], laurel.width / PX_PER_DP, laurel.height / PX_PER_DP);
  }
  console.log(`laurel: ${laurel.width} × ${laurel.height} px, ${(laurel.width / PX_PER_DP).toFixed(0)} × ${(laurel.height / PX_PER_DP).toFixed(0)} dp`);
}

// The ribbon, its lettering ("BRONZE", about x 404–536, y 531–566) painted out.
{
  const x0 = 334;
  const y0 = 516;
  let raw = crop(mockup, x0, y0, 274, 90);
  raw = paintOut(raw, 404 - x0, 529 - y0, 538 - x0, 568 - y0);
  // Above the ribbon's top edge (about y 524), drop the medal's dark inside; the card draws its own medal there.
  raw = mask(raw, (x, y) => {
    const o = (y * raw.width + x) * 4;
    return y + y0 >= 527 || 0.299 * raw.data[o] + 0.587 * raw.data[o + 1] + 0.114 * raw.data[o + 2] >= 90;
  });
  // Not trimmed: the card places it by this box.
  const ribbon = cutNavy(raw);
  for (const tier of ['bronze', 'silver', 'gold']) {
    made[`ribbon-${tier}`] = recolor(ribbon, tier);
    write(`ribbon-${tier}`, made[`ribbon-${tier}`], ribbon.width / PX_PER_DP, ribbon.height / PX_PER_DP);
  }
  console.log(`ribbon: ${ribbon.width} × ${ribbon.height} px, ${(ribbon.width / PX_PER_DP).toFixed(0)} × ${(ribbon.height / PX_PER_DP).toFixed(0)} dp`);
}

// The backdrop: the card's left, from inside its frame to short of the laurel, fading out.
{
  const x0 = 88;
  const y0 = 352;
  const w = 220;
  const h = 300;
  const img = crop(mockup, x0, y0, w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const fx = Math.min(1, (w - 1 - x) / (w * 0.45));
      const fy = Math.min(1, (h - 1 - y) / (h * 0.5));
      img.data[(y * w + x) * 4 + 3] = Math.round(255 * Math.min(fx, fy) ** 1.4);
    }
  }
  made.backdrop = img;
  write('backdrop', img, w / PX_PER_DP, h / PX_PER_DP);
}

// Light rays: 14 soft wedges, brightest near the middle, gone at the rim.
{
  const n = 512;
  const img = blank(n, n);
  const c = n / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c) / c;
      if (d >= 1) continue;
      const a = Math.atan2(y + 0.5 - c, x + 0.5 - c);
      // Wide and narrow rays, alternating.
      const ray = Math.max(0, Math.cos(a * 7)) ** 6 + 0.55 * Math.max(0, Math.cos(a * 7 + Math.PI)) ** 14;
      const fall = Math.max(0, 1 - d) ** 1.6 * Math.min(1, d / 0.18);
      const o = (y * n + x) * 4;
      img.data.set([255, 214, 120, Math.round(255 * Math.min(1, ray * fall * 0.95))], o);
    }
  }
  made.rays = img;
  write('rays', img, 340, 340);
}

// A round glow.
{
  const n = 256;
  const img = blank(n, n);
  const c = n / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c) / c;
      const a = Math.max(0, 1 - d) ** 2.2;
      img.data.set([255, 200, 90, Math.round(255 * a)], (y * n + x) * 4);
    }
  }
  made.glow = img;
  write('glow', img, 200, 200);
}

// A four-pointed star with a soft halo.
{
  const n = 128;
  const img = blank(n, n);
  const c = n / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = Math.abs(x + 0.5 - c) / c;
      const dy = Math.abs(y + 0.5 - c) / c;
      // The star: thin along both axes, |dx|^0.5 + |dy|^0.5 under 1 (an astroid-like shape).
      const s = Math.sqrt(dx) + Math.sqrt(dy);
      const star = Math.max(0, Math.min(1, (1 - s) * 6));
      const halo = Math.max(0, 1 - Math.hypot(dx, dy) * 2.2) ** 2 * 0.55;
      const a = Math.max(star, halo);
      const white = Math.max(0, 1 - s * 1.6);
      img.data.set([255, Math.round(lerp(214, 250, white)), Math.round(lerp(110, 230, white)), Math.round(255 * a)], (y * n + x) * 4);
    }
  }
  made.sparkle = img;
  write('sparkle', img, 40, 40);
}

// A gold leaf: a pointed oval, lighter along its middle.
{
  const w = 48;
  const h = 24;
  const img = blank(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w * 2 - 1;
      const v = (y + 0.5 - h / 2) / (h / 2);
      const half = (1 - u * u) ** 0.8;
      const edge = half - Math.abs(v);
      if (edge <= 0) continue;
      const l = 1 - Math.abs(v) / Math.max(half, 0.01);
      img.data.set([Math.round(lerp(196, 255, l)), Math.round(lerp(138, 226, l)), Math.round(lerp(40, 140, l)), Math.round(255 * Math.min(1, edge * 8))], (y * w + x) * 4);
    }
  }
  made.flake = img;
  write('flake', img, 14, 7);
}

console.log(`assets/deeds: ${Object.keys(made).join(', ')}`);

if (process.argv.includes('--preview')) {
  const W = 1000;
  const H = 380;
  const sheet = blank(W, H);
  for (let p = 0; p < W * H; p++) sheet.data.set([...NAVY, 255], p * 4);
  let x = 6;
  const put = (img, size) => {
    const k = size / Math.max(img.width, img.height);
    const s = resize(img, Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k)));
    for (let y = 0; y < s.height; y++) for (let i = 0; i < s.width; i++) {
      const o = (y * s.width + i) * 4;
      const d = ((y + 6) * W + x + i) * 4;
      const a = s.data[o + 3] / 255;
      for (let c = 0; c < 3; c++) sheet.data[d + c] = Math.round(s.data[o + c] * a + sheet.data[d + c] * (1 - a));
    }
    x += s.width + 6;
  };
  for (const name of ['laurel-bronze', 'laurel-silver', 'laurel-gold', 'ribbon-bronze', 'ribbon-gold', 'rays', 'sparkle', 'flake']) put(made[name], name.startsWith('ribbon') ? 140 : 110);
  // The medal as the card puts it together: a ring in the tier's metal, the laurels and the ribbon.
  x = 6;
  const yTop = 140;
  for (const [tier, ring] of [['bronze', [184, 116, 64]], ['silver', [200, 208, 220]], ['gold', [232, 178, 58]]]) {
    const ox = x - 300;
    const oy = yTop - 390;
    for (let y = 390; y < 610; y++) for (let i = 300; i < 640; i++) {
      const d = Math.hypot(i - MEDAL.cx, y - MEDAL.cy);
      if (d < 104 && d > 88) sheet.data.set([...ring, 255], ((y + oy) * W + i + ox) * 4);
    }
    const blit = (img, bx, by, flip) => {
      for (let y = 0; y < img.height; y++) for (let i = 0; i < img.width; i++) {
        const o = (y * img.width + (flip ? img.width - 1 - i : i)) * 4;
        const d = ((by + y + oy) * W + bx + i + ox) * 4;
        const a = img.data[o + 3] / 255;
        for (let c = 0; c < 3; c++) sheet.data[d + c] = Math.round(img.data[o + c] * a + sheet.data[d + c] * (1 - a));
      }
    };
    blit(made['laurel-' + tier], 312, 400, false);
    blit(made['laurel-' + tier], 2 * MEDAL.cx - 312 - made['laurel-' + tier].width, 400, true);
    blit(made['ribbon-' + tier], 334, 516, false);
    x += 330;
  }
  mkdirSync(join(root, '..', '.preview'), { recursive: true });
  writeFileSync(join(root, '..', '.preview', 'deed-art.png'), writePng(sheet));
}
