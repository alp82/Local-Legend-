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

import { circleMask, cover, crop, cutNavy, cutWhite, dim, fadeBottom, featherEllipse, over, readPng, resize, square, trim, writePng } from './png.mjs';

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
    // Not mines in the game: crystal and gem offers on the map (docs/art.md).
    ['crystal-vein', 'Crystals mine 1.png'],
    ['gem-vein', 'Gems mine 1.png'],
  ],
};
/** Source pixels per 3x pixel: a 724 px tall building becomes about 120 dp. */
const SCENE_SCALE = 0.5;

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
  const blank = () => ({ width: N, height: N, data: Buffer.alloc(N * N * 4) });
  /** Paints color(x, y) wherever inside(x, y), antialiased with 4 × 4 samples per pixel. */
  const fill = (img, inside, color) => {
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        let hit = 0;
        for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) if (inside(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4)) hit++;
        if (!hit) continue;
        const [r, g, b, a = 1] = color(x, y);
        const al = (a * hit) / 16;
        const i = (y * img.width + x) * 4;
        const ba = img.data[i + 3] / 255;
        const oa = al + ba * (1 - al);
        img.data[i] = Math.round((r * al + img.data[i] * ba * (1 - al)) / oa);
        img.data[i + 1] = Math.round((g * al + img.data[i + 1] * ba * (1 - al)) / oa);
        img.data[i + 2] = Math.round((b * al + img.data[i + 2] * ba * (1 - al)) / oa);
        img.data[i + 3] = Math.round(oa * 255);
      }
    }
  };
  const inPolygon = (pts) => (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const inEllipse = (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

  // The chest, traced by hand in Treasury 3 (130 × 130 px from 236, 490); its base, with the
  // coins and sack around it, goes under the mound.
  const OUTLINE = [[18, 40], [21, 31], [28, 27], [96, 27], [97, 33], [95, 60], [104, 66], [110, 74], [110, 100], [106, 128], [33, 128], [28, 110], [27, 90], [24, 74], [18, 52]];
  const crop130 = crop(source('Treasury 3.png'), 236, 490, 130, 130);
  const chest = blank();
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
    let img = blank();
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
      await writePicture(dir, `${unit}-${kind}`, image, w1, h1);
    }
    console.log(`units/${unit}: portrait, thumb, card`);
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
    const w1 = Math.max(1, Math.round((image.width * SCENE_SCALE) / 3));
    const h1 = Math.max(1, Math.round((image.height * SCENE_SCALE) / 3));
    write(dir, name, image, w1, h1);
    console.log(`${folder}/${name}: ${w1} × ${h1} dp`);
  }
}
