// Cuts the painted art in ../UI Assets/ out of its white background and writes app-sized
// PNGs (1x, 2x and 3x). Built-in modules only. Run from mobile/ after changing UI Assets/:
//   node scripts/cut-ui-assets.mjs
//
// - assets/ui/: HUD and tab bar icons, at a fixed square size.
// - assets/kingdom/: buildings, 3 looks each (level tiers, see artTier in lib/kingdom.ts).
// - assets/map/: mines and detour-offer markers for the map.
// Buildings and mines keep their painted scale: every look of a building is resized by the
// same factor, so a level-3 building is as much bigger as the artist drew it.
// Which source file becomes which game element, and why, is in docs/art.md.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { blank, circleMask, cover, crop, cutNavy, cutWhite, dim, fadeBottom, featherEllipse, inEllipse, inPolygon, over, paint, readPng, resize, square, trim, writePng } from './png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const art = join(root, '..', 'UI Assets');
const MOCKUP = 'Inside castle view - with building.png';
const UNIT_EXAMPLE = 'Example - unit screen.png';
const BUILDING_EXAMPLE = 'Example - building screen.png';

const cutout = (i) => trim(cutWhite(i));
/** Square icons: [source file, size in dp at 1x, prepare(image) → square image]. */
const ICONS = {
  'resource-gold': ['Resources - gold.png', 32, (i) => square(cutout(i))],
  'resource-wood': ['Resources - wood.png', 32, (i) => square(cutout(i))],
  'resource-stone': ['Resources - stone.png', 32, (i) => square(cutout(i))],
  'resource-crystal': ['Resources - crystals.png', 32, (i) => square(cutout(i))],
  'resource-gems': ['Resources - gems.png', 32, (i) => square(cutout(i))],
  // Cut from the 941 × 1672 mockup, which has no separate files for these yet. The boxes are
  // tight around each icon so the bar's gold frame stays out.
  'tab-map': [MOCKUP, 34, (i) => square(trim(cutNavy(crop(i, 50, 1560, 122, 76))))],
  'tab-army': [MOCKUP, 34, (i) => square(trim(cutNavy(crop(i, 248, 1556, 74, 82))))],
  'tab-kingdom': [MOCKUP, 34, (i) => square(trim(cutNavy(crop(i, 420, 1560, 100, 74))))],
  // The mockup's letters button (top right), without its notification dot.
  'tab-chronicle': [MOCKUP, 34, (i) => square(trim(cutNavy(crop(i, 859, 107, 50, 33))))],
  // The face inside the portrait's gold frame.
  'ruler-portrait': [MOCKUP, 60, (i) => circleMask(crop(i, 34, 16, 100, 100))],
  // Icons for the unit and building screens, cut from the filled-in examples (1086 × 1448 and
  // 1024 × 1536), which have no separate files for them.
  'icon-swords': [UNIT_EXAMPLE, 32, (i) => square(trim(cutNavy(crop(i, 515, 398, 70, 66))))],
  'icon-shield': [UNIT_EXAMPLE, 32, (i) => square(trim(cutNavy(crop(i, 782, 400, 60, 64))))],
  'icon-castle': [UNIT_EXAMPLE, 32, (i) => square(trim(cutNavy(crop(i, 518, 512, 62, 62))))],
  'icon-calendar': [UNIT_EXAMPLE, 32, (i) => square(trim(cutNavy(crop(i, 146, 826, 52, 54))))],
  'icon-hourglass': [UNIT_EXAMPLE, 32, (i) => square(trim(cutNavy(crop(i, 700, 826, 46, 54))))],
  'icon-coins': [UNIT_EXAMPLE, 32, (i) => square(trim(cutNavy(crop(i, 366, 1112, 80, 70))))],
  // The resources again, large, for what a detour cache holds.
  'loot-gold': ['Resources - gold.png', 72, (i) => square(cutout(i))],
  'loot-wood': ['Resources - wood.png', 72, (i) => square(cutout(i))],
  'loot-stone': ['Resources - stone.png', 72, (i) => square(cutout(i))],
  'loot-crystal': ['Resources - crystals.png', 72, (i) => square(cutout(i))],
  'loot-gems': ['Resources - gems.png', 72, (i) => square(cutout(i))],
};

/** Painted scenes: [output name, source file]. Each is resized by SCENE_SCALE. */
const SCENES = {
  kingdom: [
    ['keep-1', 'Castle 1.png'],
    ['keep-2', 'Castle 2.png'],
    ['keep-3', 'Castle 3.png'],
    ['treasury-1', 'Treasury 1.png'],
    ['treasury-2', 'Treasury 2.png'],
    ['treasury-3', 'Treasury 3.png'],
    ['trading-post-1', 'Trading 1.png'],
    ['trading-post-2', 'Trading 2.png'],
    ['trading-post-3', 'Trading 3.png'],
    ['mage-guild-1', 'Mage guilde 1.png'],
    ['mage-guild-2', 'Mage guilde 2.png'],
    ['mage-guild-3', 'Mage guilde 3.png'],
    ['cartographers-guild-1', 'Cartographer guild 1.png'],
    ['cartographers-guild-2', 'Cartographer guild 2.png'],
    ['cartographers-guild-3', 'Cartographer guild 3.png'],
    ['barracks-1', 'Barracks 1.png'],
    ['barracks-2', 'Barracks 2.png'],
    ['barracks-3', 'Barracks 3.png'],
    ['archery-range-1', 'Archery 1.png'],
    ['archery-range-2', 'Archery 2.png'],
    ['archery-range-3', 'Archery 3.png'],
    ['stable-1', 'Stables 1.png'],
    ['stable-2', 'Stables 2.png'],
    ['stable-3', 'Stables 3.png'],
    ['tavern-1', 'Fantasy Tavern 1.png'],
    ['tavern-2', 'Fantasy Tavern 2.png'],
    ['tavern-3', 'Fantasy Tavern 3.png'],
    ['watchtower-1', 'Watchtower 1.png'],
    ['watchtower-2', 'Watchtower 2.png'],
    ['watchtower-3', 'Watchtower 3.png'],
  ],
  map: [
    ['gold-mine-1', 'Gold Mine Upgrade Progression1.png'],
    ['gold-mine-2', 'Gold Mine Upgrade Progression2.png'],
    ['gold-mine-3', 'Gold Mine Upgrade Progression3.png'],
    ['quarry-1', 'Stone mine 1.png'],
    ['quarry-2', 'Stone mine 2.png'],
    ['quarry-3', 'Stone mine 3.png'],
    ['sawmill-1', 'Sawmill 1.png'],
    ['sawmill-2', 'Sawmill 2.png'],
    ['sawmill-3', 'Sawmill 3.png'],
    // Home on the map: the Keep's first look.
    ['home-castle', 'Castle 1.png'],
    // Not mines in the game: crystal and gem offers on the map (docs/art.md).
    ['crystal-vein', 'Crystals mine 1.png'],
    ['gem-vein', 'Gems mine 1.png'],
  ],
};
/**
 * Source pixels per 3x pixel. Kingdom buildings: a 724 px tall building becomes about 120 dp. The
 * map's paintings keep their full resolution, because the map draws them ever larger as it zooms
 * in (components/map-layers.tsx).
 */
const SCENE_SCALE = { kingdom: 0.5, map: 1 };

function write(dir, name, image, w1, h1) {
  for (const scale of [1, 2, 3]) {
    const suffix = scale === 1 ? '' : `@${scale}x`;
    writeFileSync(join(dir, `${name}${suffix}.png`), writePng(resize(image, w1 * scale, h1 * scale)));
  }
}

// Opaque pictures (the unit art over its backdrop) are far smaller as JPEG. Node has no JPEG
// encoder, so this uses jimp-compact, which Expo's tooling already installs (it's in
// package-lock.json). Without node_modules it falls back to PNG.
let Jimp = null;
try {
  const m = await import('jimp-compact');
  Jimp = m.default ?? m;
} catch {
  console.warn('jimp-compact not found (run npm install in mobile/): writing unit pictures as PNG.');
}

/** Like `write`, but JPEG when jimp-compact is there. Returns the extension written. */
async function writePicture(dir, name, image, w1, h1) {
  if (!Jimp) {
    write(dir, name, image, w1, h1);
    return 'png';
  }
  for (const scale of [1, 2, 3]) {
    const suffix = scale === 1 ? '' : `@${scale}x`;
    const px = resize(image, w1 * scale, h1 * scale);
    const jpg = await new Jimp({ data: px.data, width: px.width, height: px.height }).quality(84).getBufferAsync(Jimp.MIME_JPEG);
    writeFileSync(join(dir, `${name}${suffix}.jpg`), jpg);
  }
  return 'jpg';
}

const sources = new Map();
function source(file) {
  if (!sources.has(file)) sources.set(file, readPng(readFileSync(join(art, file))));
  return sources.get(file);
}

const uiDir = join(root, 'assets', 'ui');
rmSync(uiDir, { recursive: true, force: true });
mkdirSync(uiDir, { recursive: true });
for (const [name, [file, size, prepare]] of Object.entries(ICONS)) {
  write(uiDir, name, prepare(source(file)), size, size);
  console.log(`ui/${name}: ${size} dp`);
}

// The Walls are painted into the kingdom scene, so their building screen shows the gate cut
// from it, fading out at the edges.
{
  const gate = featherEllipse(crop(source('Inside castle view - clean.png'), 150, 1150, 480, 360), 0.55);
  write(join(root, 'assets', 'kingdom'), 'walls-gate', gate, 160, 120);
  console.log('kingdom/walls-gate: 160 × 120 dp');
}

// Detour caches on the map: the open treasure chest from Treasury 3, half buried in a mound of
// earth and grass, with a glow in the cache's color (gold supplies, blue crystal, pink gems) and a
// few of its riches on the mound. A collected cache is the same chest, grey and without the glow.
// Built at the chest's own size (150 × 150 px) so every output only scales down.
{
  const N = 150;
  const fill = paint;

  // The chest, traced by hand in Treasury 3 (130 × 130 px from 236, 490); its base, with the
  // coins and sack around it, goes under the mound.
  const OUTLINE = [[18, 40], [21, 31], [28, 27], [96, 27], [97, 33], [95, 60], [104, 66], [110, 74], [110, 100], [106, 128], [33, 128], [28, 110], [27, 90], [24, 74], [18, 52]];
  const crop130 = crop(source('Treasury 3.png'), 236, 490, 130, 130);
  const chest = blank(N, N);
  fill(chest, inPolygon(OUTLINE.map(([x, y]) => [x + 9, y + 6])), (x, y) => {
    const sx = Math.min(129, Math.max(0, x - 9));
    const sy = Math.min(129, Math.max(0, y - 6));
    const i = (sy * 130 + sx) * 4;
    return [crop130.data[i], crop130.data[i + 1], crop130.data[i + 2]];
  });
  const grey = { ...chest, data: Buffer.from(chest.data) };
  for (let i = 0; i < grey.data.length; i += 4) {
    const l = 0.3 * grey.data[i] + 0.59 * grey.data[i + 1] + 0.11 * grey.data[i + 2];
    for (let k = 0; k < 3; k++) grey.data[i + k] = Math.round(l * 0.75);
  }

  const MOUND = { cx: 72, cy: 120, rx: 62, ry: 28 };
  const moundTop = (x) => MOUND.cy - MOUND.ry * Math.sqrt(Math.max(0, 1 - ((x - MOUND.cx) / MOUND.rx) ** 2));
  const KINDS = {
    common: { glow: [255, 196, 64], loot: [[242, 193, 78], [184, 134, 11]] },
    crystal: { glow: [110, 200, 255], loot: [[143, 211, 244], [47, 122, 176]] },
    gem: { glow: [240, 120, 220], loot: [[229, 143, 216], [150, 50, 140]] },
    collected: null,
  };
  const dir = join(root, 'assets', 'map');
  for (const [kind, look] of Object.entries(KINDS)) {
    let img = blank(N, N);
    if (look) {
      const [r, g, b] = look.glow;
      fill(img, inEllipse(72, 68, 74, 66), (x, y) => {
        const d = Math.min(1, Math.hypot((x - 72) / 74, (y - 68) / 66));
        return [r, g, b, 0.95 * (1 - d) ** 1.6];
      });
    }
    img = over(img, look ? chest : grey);
    // The mound: earth darker toward its foot and in the chest's shadow, grass along its crest.
    fill(img, inEllipse(MOUND.cx, MOUND.cy, MOUND.rx, MOUND.ry), (x, y) => {
      const t = (y - (MOUND.cy - MOUND.ry)) / (2 * MOUND.ry);
      const shade = 1.08 - 0.45 * t - (Math.abs(x - 70) < 38 && y - moundTop(x) < 5 ? 0.2 : 0);
      return [Math.round(138 * shade), Math.round(98 * shade), Math.round(57 * shade)];
    });
    for (let k = 0; k < 19; k++) {
      const x = 14 + k * 6.4 + ((k * 37) % 5) - 2;
      const base = moundTop(x) + 2;
      const h = 7 + ((k * 53) % 7);
      const lean = ((k * 29) % 5) - 2;
      const green = k % 2 ? [106, 168, 79] : [78, 138, 58];
      fill(img, inPolygon([[x - 3, base], [x + 3, base], [x + lean, base - h]]), () => green);
    }
    if (look) {
      // A few of the riches, spilled on the mound: coins, or crystals and gems.
      const [face, rim] = look.loot;
      for (const [x, y] of [[34, 122], [102, 126], [60, 136], [86, 133]]) {
        if (kind === 'common') {
          fill(img, inEllipse(x, y, 6, 4), () => rim);
          fill(img, inEllipse(x, y - 1, 5, 3), () => face);
        } else {
          fill(img, inPolygon([[x, y - 7], [x + 5, y], [x, y + 4], [x - 5, y]]), () => rim);
          fill(img, inPolygon([[x, y - 5], [x + 3, y - 0.5], [x, y + 2], [x - 3, y - 0.5]]), () => face);
        }
      }
    }
    write(dir, `cache-${kind}`, img, 50, 50);
  }
  console.log('map/cache-{common,crystal,gem,collected}: 50 × 50 dp');
}

// Unit emblems for the shield beside a unit's name on its screen: gold heraldry, drawn here as
// there are no paintings of them. Three pikes (Pikeman), a bow and arrow (Archer), a horseshoe
// (Knight), a flame (Battlemage) and the dawn sun (Angel). Each is a set of shapes in a 96 × 120
// px box, filled with a gold gradient over a dark outline.
{
  const W = 96;
  const H = 120;
  const OUTLINE = [74, 46, 12];
  const gold = (x, y) => {
    const t = y / H;
    return [Math.round(255 - 30 * t), Math.round(226 - 80 * t), Math.round(140 - 95 * t)];
  };
  const union = (...fs) => (x, y) => fs.some((f) => f(x, y));
  const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const ring = (cx, cy, r0, r1) => (x, y) => {
    const d = Math.hypot(x - cx, y - cy);
    return d >= r0 && d <= r1;
  };
  /** A line from a to b, `w` px thick. */
  const line = ([ax, ay], [bx, by], w) => (x, y) => {
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy) <= w / 2;
  };
  const pike = (cx, top) => union(inPolygon([[cx, top], [cx + 7, top + 16], [cx, top + 26], [cx - 7, top + 16]]), rect(cx - 2.5, top + 22, cx + 2.5, 114), rect(cx - 7, top + 27, cx + 7, top + 31));
  const EMBLEMS = {
    pikeman: union(pike(48, 4), pike(26, 16), pike(70, 16)),
    archer: union(
      (x, y) => ring(100, 60, 76, 84)(x, y) && x < 42,
      line([40, 8], [40, 112], 2.5),
      line([14, 60], [84, 60], 4),
      inPolygon([[94, 60], [80, 51], [80, 69]]),
      inPolygon([[14, 60], [6, 50], [20, 56]]),
      inPolygon([[14, 60], [6, 70], [20, 64]]),
    ),
    knight: (x, y) => ring(48, 58, 22, 40)(x, y) && !(y > 70 && Math.abs(x - 48) < 22) && !(y > 92),
    battlemage: union(
      inPolygon([[48, 6], [62, 34], [74, 58], [76, 80], [66, 104], [48, 112], [30, 104], [20, 80], [24, 58], [36, 42], [40, 26]]),
    ),
    angel: union(
      inEllipse(48, 60, 20, 20),
      ...Array.from({ length: 12 }, (_, k) => {
        const a = (k * Math.PI) / 6;
        const r0 = 24;
        const r1 = k % 2 ? 38 : 46;
        const w = 0.16;
        return inPolygon([
          [48 + r0 * Math.cos(a - w), 60 + r0 * Math.sin(a - w)],
          [48 + r1 * Math.cos(a), 60 + r1 * Math.sin(a)],
          [48 + r0 * Math.cos(a + w), 60 + r0 * Math.sin(a + w)],
        ]);
      }),
    ),
  };
  // Details in the outline color, drawn over the gold: the horseshoe's nail holes, the flame's heart.
  const DETAILS = {
    knight: union(...[160, 205, 250, 290, 335, 20].map((deg) => inEllipse(48 + 31 * Math.cos((deg * Math.PI) / 180), 58 + 31 * Math.sin((deg * Math.PI) / 180), 2.6, 2.6))),
    battlemage: inPolygon([[48, 52], [58, 74], [60, 90], [48, 102], [36, 90], [38, 74]]),
  };
  const dir = join(root, 'assets', 'units');
  for (const [unit, shape] of Object.entries(EMBLEMS)) {
    const img = blank(W, H);
    const around = (x, y) => shape(x, y) || [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]].some(([dx, dy]) => shape(x + dx, y + dy));
    paint(img, around, () => OUTLINE);
    paint(img, shape, gold);
    if (DETAILS[unit]) paint(img, DETAILS[unit], unit === 'battlemage' ? () => [255, 244, 200] : () => OUTLINE);
    write(dir, `${unit}-emblem`, img, 32, 40);
  }
  console.log('units/*-emblem: 32 × 40 dp');
}

// Mist camps on the map (docs/camps.md), drawn here as there are no paintings of them: raiders
// (a tent and a campfire), a warband (two tents and a war banner) and a stronghold (a spiked
// palisade with a watchtower), each on a mound of dark Mist with pale wisps. A defeated camp is
// the same drawing in grey, the fire out. And the marching army: a blue badge with gold swords.
{
  const N = 150;
  const fillPoly = (img, pts, rgb, a = 1) => paint(img, inPolygon(pts), () => [...rgb, a]);
  const MIST = [70, 66, 92];
  const TENT = [96, 74, 58];
  const TENT_DARK = [58, 42, 34];
  const RED = [176, 38, 34];
  const WOOD = [92, 64, 40];
  const tent = (img, cx, base, w, h, color = TENT, dark = TENT_DARK) => {
    fillPoly(img, [[cx - w / 2, base], [cx, base - h], [cx + w / 2, base]], color);
    fillPoly(img, [[cx, base - h], [cx + w / 2, base], [cx + w * 0.18, base]], dark);
    fillPoly(img, [[cx - w * 0.12, base], [cx, base - h * 0.45], [cx + w * 0.12, base]], [24, 18, 16]);
  };
  const fire = (img, cx, base) => {
    paint(img, inEllipse(cx, base - 6, 16, 12), (x, y) => [255, 150, 40, 0.35 * (1 - Math.min(1, Math.hypot((x - cx) / 16, (y - base + 6) / 12)))]);
    fillPoly(img, [[cx - 6, base], [cx - 2, base - 14], [cx + 1, base - 8], [cx + 4, base - 16], [cx + 7, base]], [255, 140, 30]);
    fillPoly(img, [[cx - 3, base], [cx, base - 8], [cx + 3, base]], [255, 226, 120]);
  };
  const banner = (img, x, top, base) => {
    fillPoly(img, [[x - 1.5, top], [x + 1.5, top], [x + 1.5, base], [x - 1.5, base]], WOOD);
    fillPoly(img, [[x + 1.5, top + 2], [x + 22, top + 7], [x + 1.5, top + 16]], RED);
    fillPoly(img, [[x - 4, top + 2], [x, top - 6], [x + 4, top + 2]], [200, 200, 205]);
  };
  const ground = (img) => {
    paint(img, inEllipse(75, 122, 66, 22), (x, y) => {
      const t = (y - 100) / 44;
      return [Math.round(MIST[0] * (1.15 - 0.4 * t)), Math.round(MIST[1] * (1.15 - 0.4 * t)), Math.round(MIST[2] * (1.15 - 0.4 * t))];
    });
  };
  const wisps = (img) => {
    for (const [cx, cy, rx, ry] of [[30, 112, 26, 7], [118, 108, 24, 6], [80, 136, 34, 6]]) {
      paint(img, inEllipse(cx, cy, rx, ry), (x, y) => [214, 210, 232, 0.55 * (1 - Math.hypot((x - cx) / rx, (y - cy) / ry))]);
    }
  };
  const CAMPS = {
    raiders: (img) => {
      tent(img, 68, 118, 64, 58);
      fire(img, 112, 122);
    },
    warband: (img) => {
      tent(img, 48, 116, 54, 50);
      tent(img, 98, 120, 62, 58);
      banner(img, 74, 28, 112);
      fire(img, 74, 128);
    },
    stronghold: (img) => {
      // A watchtower behind a palisade of sharpened stakes.
      fillPoly(img, [[90, 50], [118, 50], [116, 112], [92, 112]], WOOD);
      fillPoly(img, [[86, 50], [104, 30], [122, 50]], RED);
      fillPoly(img, [[100, 66], [108, 66], [108, 78], [100, 78]], [30, 22, 18]);
      for (let x = 22; x <= 128; x += 11) {
        fillPoly(img, [[x - 5, 124], [x - 5, 84], [x, 74], [x + 5, 84], [x + 5, 124]], x % 2 ? [110, 80, 52] : [96, 68, 44]);
      }
      banner(img, 40, 30, 86);
    },
  };
  const grey = (img) => {
    const g = blank(N, N);
    for (let i = 0; i < img.data.length; i += 4) {
      const l = 0.3 * img.data[i] + 0.59 * img.data[i + 1] + 0.11 * img.data[i + 2];
      for (let k = 0; k < 3; k++) g.data[i + k] = Math.round(l * 0.8);
      g.data[i + 3] = img.data[i + 3];
    }
    return g;
  };
  const dir = join(root, 'assets', 'map');
  for (const [kind, draw] of Object.entries(CAMPS)) {
    const img = blank(N, N);
    ground(img);
    draw(img);
    wisps(img);
    write(dir, `camp-${kind}`, img, 50, 50);
    write(dir, `camp-${kind}-defeated`, grey(img), 50, 50);
  }
  const army = blank(N, N);
  paint(army, inEllipse(75, 75, 60, 60), () => [201, 161, 74]);
  paint(army, inEllipse(75, 75, 54, 54), (x, y) => [Math.round(37 - (y - 21) * 0.1), Math.round(99 - (y - 21) * 0.25), Math.round(201 - (y - 21) * 0.5)]);
  const swords = resize(square(trim(cutNavy(crop(source(UNIT_EXAMPLE), 515, 398, 70, 66)))), 84, 84);
  const placed = blank(N, N);
  for (let y = 0; y < 84; y++) swords.data.copy(placed.data, ((y + 33) * N + 33) * 4, y * 84 * 4, (y + 1) * 84 * 4);
  write(dir, 'march-army', over(army, placed), 40, 40);
  console.log('map/camp-*: 50 × 50 dp, map/march-army: 40 × 40 dp');
}


// Unit art (UI Assets/Unit - *.png, 1086 × 1448 with transparent backgrounds), cut three ways so
// every unit looks the same everywhere: each crop of the figure stands over the sky and castles
// of the kingdom painting, dimmed so the figure stands out.
//   portrait: the unit screen's gold frame, above its laurels (the bottom fades into its navy);
//   thumb: the square in a building's "Trained here" rows;
//   card: the Army tab's card for a unit without a painted card.
// Boxes are [x, y, w, h] in the unit's image, chosen to frame head to waist (portrait, card) or
// head and shoulders (thumb).
const UNIT_ART = {
  pikeman: { file: 'Unit - Pikeman.png', portrait: [60, 0, 980, 1107], thumb: [250, 80, 580, 580], card: [0, 0, 1086, 804] },
  archer: { file: 'Unit - Archer.png', portrait: [150, 0, 840, 949], thumb: [290, 0, 400, 400], card: [60, 0, 980, 725] },
  battlemage: { file: 'Unit - Battlemage.png', portrait: [110, 0, 890, 1006], thumb: [340, 10, 400, 400], card: [80, 0, 960, 711] },
  knight: { file: 'Unit - Knight.png', portrait: [40, 0, 1020, 1152], thumb: [300, 30, 400, 400], card: [0, 0, 1086, 804] },
  angel: { file: 'Unit - Angel.png', portrait: [20, 0, 1040, 1175], thumb: [360, 100, 440, 440], card: [0, 40, 1086, 804] },
};
/** Sizes in dp at 1x: the portrait fills the frame's art area above the laurels (322 × 364 template px). */
const UNIT_SIZES = { portrait: [161, 182], thumb: [74, 74], card: [180, 133] };
const PANEL_NAVY = [10, 29, 58];
const CARD_BRIGHTNESS = 1.12;
{
  const sky = source('Inside castle view - clean.png');
  const backdrop = crop(sky, 0, 0, 941, 520);
  const dir = join(root, 'assets', 'units');
  mkdirSync(dir, { recursive: true });
  for (const [unit, def] of Object.entries(UNIT_ART)) {
    const figure = source(def.file);
    for (const [kind, [w1, h1]] of Object.entries(UNIT_SIZES)) {
      const [x, y, w, h] = def[kind];
      const W3 = w1 * 3;
      const H3 = h1 * 3;
      let image = over(dim(cover(backdrop, W3, H3), 0.78), cover(crop(figure, x, y, w, h), W3, H3));
      if (kind === 'portrait') image = fadeBottom(image, PANEL_NAVY, 0.16);
      // The Army tab's cards sit small on dark navy, so their pictures are 12% brighter.
      if (kind === 'card') {
        const lit = Buffer.from(image.data);
        for (let i = 0; i < lit.length; i += 4) for (let c = 0; c < 3; c++) lit[i + c] = Math.min(255, Math.round(lit[i + c] * CARD_BRIGHTNESS));
        image = { ...image, data: lit };
      }
      await writePicture(dir, `${unit}-${kind}`, image, w1, h1);
    }
    console.log(`units/${unit}: portrait, thumb, card`);
  }
}

// Heroes (UI Assets/Hero - *.png, 1086 × 1448 with transparent backgrounds): the Ruler the
// player picks (docs/heroes.md). Each over the same dimmed sky as the units:
//   portrait: head and shoulders, for the top bar and the Ruler screen (a 260 px square around
//     the face, chosen by eye);
//   card: the whole figure, for the hero picker.
const HERO_ART = {
  wayfinder: { file: 'Hero - Wayfinder.png', portrait: [390, 5] },
  treasurer: { file: 'Hero - Treasurer.png', portrait: [391, 0] },
  warden: { file: 'Hero - Warden.png', portrait: [413, 14] },
  warlord: { file: 'Hero - Warlord.png', portrait: [478, 40] },
  pathfinder: { file: 'Hero - Pathfinder.png', portrait: [402, 21] },
  builder: { file: 'Hero - Builder.png', portrait: [402, 0] },
  seer: { file: 'Hero - Seer.png', portrait: [424, 32] },
  rider: { file: 'Hero - Rider.png', portrait: [411, 32] },
};
{
  const backdrop = crop(source('Inside castle view - clean.png'), 0, 0, 941, 520);
  const dir = join(root, 'assets', 'heroes');
  mkdirSync(dir, { recursive: true });
  for (const [hero, def] of Object.entries(HERO_ART)) {
    const figure = source(def.file);
    const [px, py] = def.portrait;
    const portrait = over(dim(cover(backdrop, 240, 240), 0.78), resize(crop(figure, px, py, 260, 260), 240, 240));
    await writePicture(dir, `${hero}-portrait`, portrait, 80, 80);
    const card = over(dim(cover(backdrop, 450, 600), 0.78), resize(figure, 450, 600));
    await writePicture(dir, `${hero}-card`, card, 150, 200);
    console.log(`heroes/${hero}: portrait, card`);
  }
}

// The unit screen's template (UI Assets/Template - unit screen.png, 941 × 1672) down to its closing
// ornament (the plain navy under it is left out), and 3-row strips of the plain bands between its
// sections (template rows 866, 1012, 1158 and 1404), which the app stretches to share out a tall
// phone's extra height. Plus the portrait frame's two cut top corners, clear inside the frame,
// drawn over the portrait so it never shows past them.
{
  const template = source('Template - unit screen.png');
  const dir = join(root, 'assets', 'kingdom', 'screens');
  await writePicture(dir, 'unit-screen', crop(template, 0, 0, 941, 1536), 314, 512);
  for (const y of [866, 1012, 1158, 1404]) await writePicture(dir, `unit-screen-gap-${y}`, crop(template, 0, y, 941, 3), 314, 1);
  // inside(x, y) > 0 inside the frame's opening, in template pixels; the corners are cut 29 px.
  const corner = (x0, inside) => {
    const c = crop(template, x0, 222, 51, 51);
    for (let y = 0; y < 51; y++) {
      for (let x = 0; x < 51; x++) c.data[(y * 51 + x) * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, 0.5 - inside(x0 + x, 222 + y))));
    }
    return c;
  };
  write(dir, 'unit-frame-tl', corner(56, (x, y) => Math.min(x - 71, y - 236, (x - 71 + y - 236 - 29) / Math.SQRT2)), 17, 17);
  write(dir, 'unit-frame-tr', corner(355, (x, y) => Math.min(391 - x, y - 236, (391 - x + y - 236 - 28) / Math.SQRT2)), 17, 17);
  console.log('kingdom/screens/unit-screen, unit-screen-gap-*, unit-frame-{tl,tr}');
}

for (const [folder, list] of Object.entries(SCENES)) {
  const dir = join(root, 'assets', folder);
  mkdirSync(dir, { recursive: true });
  for (const [name, file] of list) {
    const image = cutout(source(file));
    const w1 = Math.max(1, Math.round((image.width * SCENE_SCALE[folder]) / 3));
    const h1 = Math.max(1, Math.round((image.height * SCENE_SCALE[folder]) / 3));
    write(dir, name, image, w1, h1);
    console.log(`${folder}/${name}: ${w1} × ${h1} dp`);
  }
}
