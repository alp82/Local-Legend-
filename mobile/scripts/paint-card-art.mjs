// Paints the scenes at the top of the game's cards (components/card-scene.tsx, docs/art.md "Card
// scenes") from the paintings in UI Assets/, into assets/cards/, 1080 × 480 each: what the card is
// about, standing in the game's own landscapes, fading into the cards' navy at the bottom.
// Run from mobile/ after changing them, all of them or only some:
//   node scripts/paint-card-art.mjs [name…]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import Jimp from 'jimp-compact';

import { root, source } from './art-io.mjs';
import { crop, cutWhite, enlarge, resize, trim } from './png.mjs';

const dir = join(root, 'assets', 'cards');
mkdirSync(dir, { recursive: true });

const W = 1080;
const H = 480;
/** The cards' navy (components/lair-ui.tsx LAIR_NAVY). */
const NAVY = [15, 34, 54];
const GOLD = [255, 205, 96];
const VIOLET = [168, 120, 255];

const clamp01 = (t) => Math.max(0, Math.min(1, t));
const ease = (t) => t * t * (3 - 2 * t);
const smooth = (a, b, v) => ease(clamp01((v - a) / (b - a)));

// ---------------------------------------------------------------------------
// Brushes. Each changes the scene it's given.
// ---------------------------------------------------------------------------

const scaled = (img, w, h) => (w > img.width ? enlarge(img, w, h) : resize(img, w, h));

/** A landscape: the box [x, y, width] of a painting, filling the scene. */
function land(file, [x, y, w]) {
  const h = Math.round((w * H) / W);
  const img = scaled(crop(source(file), x, y, w, h), W, H);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
  return img;
}

/** Changes every pixel: f([r, g, b], u, v) → [r, g, b], with u and v from 0 to 1. */
function each(img, f) {
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const o = (y * img.width + x) * 4;
      const c = f([img.data[o], img.data[o + 1], img.data[o + 2]], x / img.width, y / img.height);
      for (let i = 0; i < 3; i++) img.data[o + i] = Math.max(0, Math.min(255, Math.round(c[i])));
    }
  }
  return img;
}

/** Turns day into dusk or night: less light, tinted, keeping what already shines warm (a flame, a window). */
function dusk(img, tint, keepFire = false) {
  return each(img, (c) => {
    const lit = keepFire ? smooth(60, 130, c[0] - c[2]) * smooth(200, 250, c[0]) : 0;
    const l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
    return c.map((v, i) => {
      const night = (v * 0.55 + l * 0.45) * tint[i];
      return night + (v - night) * lit;
    });
  });
}

/** Light added round (cx, cy), fading out at rx, ry. */
function glow(img, cx, cy, rx, ry, color, strength) {
  for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(H, cy + ry); y++) {
    for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(W, cx + rx); x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d >= 1) continue;
      const k = strength * (1 - d) ** 2;
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) img.data[o + c] = Math.min(255, Math.round(img.data[o + c] + (255 - img.data[o + c]) * k * (color[c] / 255)));
    }
  }
  return img;
}

/** Four-pointed stars: [x, y, size]. */
function stars(img, list, color) {
  for (const [sx, sy, s] of list) {
    for (let y = Math.max(0, sy - s); y <= Math.min(H - 1, sy + s); y++) {
      for (let x = Math.max(0, sx - s); x <= Math.min(W - 1, sx + s); x++) {
        const dx = Math.abs(x - sx) / s;
        const dy = Math.abs(y - sy) / s;
        const star = Math.max(0, 1 - (Math.sqrt(dx) + Math.sqrt(dy)) ** 2 * 0.9);
        const k = clamp01(star * 2.2);
        const o = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) img.data[o + c] = Math.round(img.data[o + c] + (color[c] + (255 - color[c]) * star - img.data[o + c]) * k);
      }
    }
  }
  return img;
}

/** Draws a cut-out `fh` tall, its middle at cx and its foot at `foot`, with a soft shadow under it when it stands. */
function stand(img, figure, { cx, foot, fh, shadow = 0, flip = false, light = 1 }) {
  const fw = Math.round((figure.width * fh) / figure.height);
  const f = scaled(figure, fw, fh);
  const x0 = Math.round(cx - fw / 2);
  const y0 = Math.round(foot - fh);
  if (shadow) {
    const [rx, ry] = [fw * 0.52, fw * 0.11];
    for (let y = Math.max(0, Math.floor(foot - ry * 1.6)); y < Math.min(H, foot + ry); y++) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(W, cx + rx); x++) {
        const d = Math.hypot((x - cx) / rx, (y - foot + ry * 0.3) / ry);
        if (d >= 1) continue;
        const k = 1 - shadow * (1 - d * d);
        const o = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) img.data[o + c] = Math.round(img.data[o + c] * k);
      }
    }
  }
  for (let y = Math.max(0, -y0); y < fh && y0 + y < H; y++) {
    for (let x = 0; x < fw; x++) {
      const X = x0 + x;
      if (X < 0 || X >= W) continue;
      const s = (y * fw + (flip ? fw - 1 - x : x)) * 4;
      const a = f.data[s + 3] / 255;
      if (a < 0.03) continue;
      const o = ((y0 + y) * W + X) * 4;
      for (let c = 0; c < 3; c++) img.data[o + c] = Math.round(img.data[o + c] * (1 - a) + Math.min(255, f.data[s + c] * light) * a);
    }
  }
  return img;
}

/** Smooth noise from 0 to 1, for fog. */
function noise(x, y) {
  const at = (i, j) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  let sum = 0;
  let k = 0.5;
  for (let o = 0; o < 5; o++) {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [ease(x - i), ease(y - j)];
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
    const low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
    sum += k * (top + (low - top) * v);
    k /= 2;
    x = x * 2 + 17.3;
    y = y * 2 + 9.1;
  }
  return sum / 0.97;
}

/** Fog in drifting banks, as thick as thick(u, v) says. */
function fog(img, thick, light, dark) {
  return each(img, (c, u, v) => {
    const bend = noise(u * 3 + 40, v * 3);
    const n = noise(u * 4.5 + bend * 1.6, v * 5.5 + bend);
    const a = clamp01(thick(u, v) * (0.35 + 1.3 * smooth(0.25, 0.8, n)));
    const t = smooth(0.3, 0.75, noise(u * 7 + 11, v * 8 + bend * 2));
    return c.map((x, i) => x + (dark[i] + (light[i] - dark[i]) * t - x) * a);
  });
}

/** The end of every scene: its corners darken a little, and its bottom fades into the card. */
function finish(img) {
  return each(img, (c, u, v) => {
    const edge = 1 - 0.28 * smooth(0.6, 1.25, Math.hypot((u - 0.5) * 2, (v - 0.45) * 1.5));
    const k = 1 - smooth(0.74, 0.99, v);
    return c.map((x, i) => NAVY[i] + (x * edge - NAVY[i]) * k);
  });
}

// ---------------------------------------------------------------------------
// The scenes
// ---------------------------------------------------------------------------

const TERRACE = 'Building screen - terrace.png';
const BALCONY = 'Building screen - balcony.png';
const PROFILE = 'Profile - background.png';
const KINGDOM = 'Inside castle view - clean.png';
const SPARKS = [[212, 96, 26], [300, 196, 13], [842, 70, 30], [905, 214, 15], [770, 40, 12], [250, 330, 14], [842, 340, 18], [150, 220, 11], [968, 120, 13]];

/** A clearing at night with leaves at its sides, from the chest card's painting, and light in the middle. */
function glade(color) {
  const img = scaled(crop(source('Example - chest card.png'), 90, 256, 746, 332), W, H);
  each(img, (c, u, v) => {
    // The chest goes, and so does the concept's close button.
    const chest = smooth(0.13, 0.25, u) * (1 - smooth(0.78, 0.9, u));
    const button = 1 - smooth(0.055, 0.085, Math.hypot(u - 0.945, (v - 0.12) * 0.444));
    const k = Math.max(chest, button);
    const base = [10 + 10 * (1 - v), 30 + 16 * (1 - v), 52 + 22 * (1 - v)];
    return c.map((x, i) => x + (base[i] - x) * k);
  });
  glow(img, W / 2, 250, 520, 330, color, 0.55);
  return img;
}

/**
 * A small painting on white, cut out larger than it was painted: enlarged first, so its edge stays
 * fine, then trimmed by a pixel or two where the white still shines through. A higher `threshold`
 * keeps pale parts at its edge, like a gem's shine.
 */
function cutLarge(file, fh, threshold) {
  const src = source(file);
  const flat = { ...src, data: Buffer.from(src.data) };
  for (let o = 0; o < flat.data.length; o += 4) {
    const a = flat.data[o + 3] / 255;
    for (let c = 0; c < 3; c++) flat.data[o + c] = Math.round(flat.data[o + c] * a + 255 * (1 - a));
    flat.data[o + 3] = 255;
  }
  const box = trim(cutWhite(flat));
  const k = (fh * 1.02) / box.height;
  const cut = cutWhite(enlarge(flat, Math.round(src.width * k), Math.round(src.height * k)), { threshold });
  const { width: w, height: h, data } = cut;
  const alpha = new Float32Array(w * h);
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      let low = 255;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (i * i + j * j <= 5) low = Math.min(low, data[((y + j) * w + x + i) * 4 + 3]);
      alpha[y * w + x] = low;
    }
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let sum = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += alpha[(y + j) * w + x + i];
      data[(y * w + x) * 4 + 3] = Math.round(sum / 9);
    }
  }
  return trim(cut);
}

/** A resource's pile in the clearing: what a trade gives. */
const pile = (file, color, threshold = 215) => () => {
  const img = glade(color);
  stand(img, cutLarge(file, 400, threshold), { cx: W / 2, foot: 440, fh: 400, shadow: 0.5 });
  return stars(img, SPARKS, color);
};

const figure = (name) => trim(source(`${name}.png`), { min: 40 });
/** Cuts a building out of its white background, as cut-ui-assets.mjs does. */
const building = (name) => trim(cutWhite(source(`${name}.png`)));

/** The balcony over the valley under a violet sky, for magic. */
function magic() {
  const img = dusk(land(BALCONY, [0, 30, 941]), [0.5, 0.42, 0.86]);
  glow(img, W / 2, 210, 620, 380, VIOLET, 0.5);
  return stars(img, SPARKS, [214, 190, 255]);
}

const SCENES = {
  gold: pile('Resources - gold.png', GOLD),
  wood: pile('Resources - wood.png', [255, 190, 110]),
  stone: pile('Resources - stone.png', [190, 214, 240]),
  crystal: pile('Resources - crystals.png', [110, 190, 255]),
  gems: pile('Resources - gems.png', [255, 130, 220], 240),

  // The spells.
  lure() {
    const img = glade(VIOLET);
    stand(img, figure('Cache - Hidden chest'), { cx: W / 2, foot: 452, fh: 430, shadow: 0.5 });
    return stars(img, SPARKS, [214, 190, 255]);
  },
  scry() {
    const img = magic();
    const orb = crop(source('Hero - Seer.png'), 770, 0, 316, 400);
    stand(img, figure('Cache - Hidden chest'), { cx: 690, foot: 446, fh: 360, shadow: 0.5 });
    glow(img, 370, 170, 300, 260, VIOLET, 0.7);
    return stand(img, orb, { cx: 370, foot: 500, fh: 500 });
  },
  farSight: () => stand(magic(), figure('Hero - Seer'), { cx: W / 2 - 40, foot: 1180, fh: 1160 }),
  ward: () => stand(magic(), figure('Hero - Warden'), { cx: W / 2, foot: 950, fh: 930 }),
  rally: () => stand(magic(), figure('Hero - Warlord'), { cx: W / 2, foot: 950, fh: 930 }),

  // The gate's fires at nightfall.
  beacon() {
    const img = dusk(land(KINGDOM, [40, 1240, 640]), [0.42, 0.42, 0.72], true);
    for (const [x, y] of [[317, 222], [737, 306]]) glow(img, x, y, 330, 300, [255, 150, 50], 0.75);
    return stars(img, [[292, 92, 14], [352, 58, 10], [774, 170, 16], [712, 128, 10], [560, 70, 9]], [255, 196, 110]);
  },
  castle: () => stand(land(TERRACE, [0, 40, 941]), building('Castle 3'), { cx: W / 2, foot: 470, fh: 455, shadow: 0.35 }),
  kingdom: () => land(KINGDOM, [90, 95, 851]),
  friends() {
    const img = land(BALCONY, [0, 40, 941]);
    stand(img, figure('Hero - Rider'), { cx: 690, foot: 940, fh: 900 });
    return stand(img, figure('Hero - Pathfinder'), { cx: 375, foot: 960, fh: 910 });
  },
  boss: () => land('Camp - Lair monsters.png', [0, 0, 1448]),
  guide: () => stand(land(PROFILE, [0, 40, 941]), figure('Hero - Pathfinder'), { cx: W / 2, foot: 960, fh: 930 }),
  trouble: () => land('Camp - Lair monsters.png', [800, 376, 648]),
  scout: () => stand(dusk(land(TERRACE, [0, 40, 941]), [0.74, 0.7, 0.92], true), building('Watchtower 3'), { cx: W / 2, foot: 474, fh: 462, shadow: 0.4, light: 0.94 }),

  // The fog over the valley at night, and the same fog halfway over the player's land.
  mist() {
    const img = dusk(land(PROFILE, [141, 60, 800]), [0.36, 0.34, 0.66]);
    glow(img, 760, 130, 420, 260, [190, 160, 255], 0.35);
    return fog(img, (u, v) => 0.12 + 1.05 * smooth(0.25, 0.95, v) + 0.35 * smooth(0.5, 0, u), [176, 164, 216], [58, 48, 104]);
  },
  lost() {
    const day = land(PROFILE, [0, 330, 941]);
    const night = dusk(land(PROFILE, [0, 330, 941]), [0.4, 0.38, 0.7]);
    fog(night, (u, v) => 0.95 * smooth(0.42, 0.85, u) + 0.25 * v, [186, 174, 224], [66, 56, 114]);
    let i = 0;
    return each(day, (c, u, v) => {
      const o = i++ * 4;
      const k = smooth(0.34, 0.62, u + 0.16 * (noise(v * 4, 3) - 0.5));
      return c.map((x, j) => x + (night.data[o + j] - x) * k);
    });
  },

  // The same land once an army took it back.
  reclaimed: () => stand(land(PROFILE, [0, 330, 941]), figure('Hero - Warlord'), { cx: W / 2 + 30, foot: 950, fh: 930 }),

  // Behind what a celebration shows: a new mine, a building raised, a medal.
  valley: () => each(land(TERRACE, [0, 20, 941]), (c) => c.map((x, i) => x * [0.72, 0.74, 0.84][i])),
  night: () => stars(dusk(land(BALCONY, [0, 30, 941]), [0.34, 0.42, 0.72]), SPARKS, GOLD),
};

const only = process.argv.slice(2);
for (const [name, scene] of Object.entries(SCENES)) {
  if (only.length > 0 && !only.includes(name)) continue;
  const img = finish(scene());
  const jpg = await new Jimp({ data: img.data, width: W, height: H }).quality(84).getBufferAsync(Jimp.MIME_JPEG);
  writeFileSync(join(dir, `${name}.jpg`), jpg);
  console.log(`cards/${name}.jpg: ${Math.round(jpg.length / 1024)} KB`);
}
