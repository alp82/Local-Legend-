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
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { root, source, write, writePicture } from './art-io.mjs';
import { blank, circleMask, cover, crop, cutNavy, cutWhite, dim, fadeBottom, featherEllipse, inEllipse, inPolygon, over, paint, resize, square, trim } from './png.mjs';

const MOCKUP = 'Inside castle view - with building.png';
const UNIT_EXAMPLE = 'Example - unit screen.png';
const BUILDING_EXAMPLE = 'Example - building screen.png';
const MAP_EXAMPLE = 'Example - map screen.png';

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
  // The map screen's stat chips: footsteps, flag and Mist orb.
  'icon-steps': [MAP_EXAMPLE, 24, (i) => square(trim(cutNavy(crop(i, 60, 300, 50, 48))))],
  'icon-flag': [MAP_EXAMPLE, 24, (i) => square(trim(cutNavy(crop(i, 385, 300, 46, 46))))],
  'icon-mist': [MAP_EXAMPLE, 24, (i) => circleMask(crop(i, 705, 302, 48, 48))],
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
    // The floating chapel, and the Grail, which has one level.
    ['order-of-the-dawn-1', 'Order of the Dawn 1.png'],
    ['order-of-the-dawn-2', 'Order of the Dawn 2.png'],
    ['order-of-the-dawn-3', 'Order of the Dawn 3.png'],
    ['grail', 'Grail.png'],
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
    // Home on the map: the Keep, at the look of its level.
    ['home-castle-1', 'Castle 1.png'],
    ['home-castle-2', 'Castle 2.png'],
    ['home-castle-3', 'Castle 3.png'],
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

/**
 * Where the white background shows through gaps in a painting (a crane, a railing, a flag's pole):
 * a point in each, in the cut picture's pixels. Found by eye, since pale stone and foam are just
 * as white.
 */
const GAPS = {
  'Order of the Dawn 1.png': [[477, 69], [429, 266], [502, 276], [261, 364], [293, 350], [142, 583], [82, 632]],
  'Order of the Dawn 2.png': [[166, 609]],
  'Order of the Dawn 3.png': [[943, 483], [213, 600], [146, 619], [133, 616], [122, 630], [159, 623], [151, 644], [85, 676], [98, 678], [69, 681], [55, 687]],
  'Grail.png': [[583, 155], [562, 154], [489, 154], [487, 165], [822, 341]],
  'Castle 1.png': [[311, 21]],
  'Castle 2.png': [[346, 25], [139, 305]],
  'Castle 3.png': [[356, 33]],
  'Gold Mine Upgrade Progression2.png': [[488, 239]],
  'Gold Mine Upgrade Progression3.png': [[590, 67], [544, 100], [511, 121], [531, 132], [650, 139], [634, 142], [537, 154], [613, 176], [675, 176], [545, 206], [551, 224], [523, 225], [632, 291]],
  'Stone mine 1.png': [[422, 162], [427, 201], [433, 201]],
  'Stone mine 2.png': [[442, 82], [397, 96], [457, 136], [448, 137], [455, 223], [476, 230], [494, 240]],
  'Stone mine 3.png': [[515, 155], [437, 178], [504, 185], [545, 239], [556, 239], [436, 241], [464, 252], [465, 298]],
  'Sawmill 2.png': [[88, 312], [62, 325]],
  'Sawmill 3.png': [[315, 24], [271, 155], [579, 205], [534, 221], [516, 231], [642, 245], [634, 248], [149, 297]],
};

/** Paintings on a light grey background instead of a white one. */
const BACKGROUND = { 'Grail.png': { white: 215, threshold: 200 } };

/**
 * A painted halo whose light reaches past its ring: the ring's middle and outer radius, how far the
 * light goes, and the outline of what stands above or beside it (the spire, the wings), found by
 * eye. All in the cut picture's pixels.
 */
const HALO = {
  'Order of the Dawn 3.png': {
    x: 640,
    y: 343,
    r: 273,
    reach: 80,
    keep: [
      [[646, 0], [655, 0], [659, 42], [671, 56], [664, 90], [637, 90], [629, 56], [641, 42]],
      [[0, 160], [160, 168], [215, 214], [270, 232], [318, 243], [352, 262], [372, 290], [372, 400], [0, 400]],
      [[1153, 160], [1092, 172], [1050, 212], [985, 246], [935, 268], [910, 294], [910, 400], [1153, 400]],
    ],
  },
};

/** Fades the pale light outside a halo's ring into nothing, where the cut would leave a torn edge. */
function softenHalo(img, { x: cx, y: cy, r, reach, keep }) {
  const { width: w } = img;
  const kept = keep.map(inPolygon);
  const data = Buffer.from(img.data);
  for (let y = 0; y < cy; y++) {
    for (let x = 0; x < w; x++) {
      const away = Math.hypot(x - cx, y - cy) - r;
      const o = (y * w + x) * 4;
      // What's kept has the light behind it, where the cut left it clear.
      if (away <= 0 || (data[o + 3] > 0 && kept.some((inside) => inside(x, y)))) continue;
      const near = Math.max(0, 1 - away / reach);
      data.set([255, 236, 184, Math.round(200 * near * near)], o);
    }
  }
  return { ...img, data };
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

// Greys a picture out (a collected cache, a defeated camp), keeping its alpha.
function greyOf(img, k = 0.78) {
  const out = Buffer.from(img.data);
  for (let i = 0; i < out.length; i += 4) {
    const l = 0.3 * out[i] + 0.59 * out[i + 1] + 0.11 * out[i + 2];
    for (let c = 0; c < 3; c++) out[i + c] = Math.round(l * k);
  }
  return { width: img.width, height: img.height, data: out };
}

// Places `img` on a transparent `w` × `h` canvas at (ox, oy).
function placeOn(img, w, h, ox, oy) {
  const out = blank(w, h);
  for (let y = 0; y < img.height; y++) {
    if (oy + y < 0 || oy + y >= h) continue;
    img.data.copy(out.data, ((oy + y) * w + ox) * 4, y * img.width * 4, (y + 1) * img.width * 4);
  }
  return out;
}

// Detour caches: the hidden chest (UI Assets/Cache - Hidden chest.png), overgrown with ivy and
// moss. On the map it sits in a glow of the cache's color (gold supplies, blue crystal, pink
// gems); a collected cache is the same chest in grey, without the glow. The cache card shows the
// chest large (cache-chest) and draws its own glow.
{
  const chest = square(trim(source('Cache - Hidden chest.png'), { min: 20 }));
  const N = 150;
  const onMap = placeOn(resize(chest, 112, 112), N, N, 19, N - 116);
  const KINDS = { common: [255, 196, 64], crystal: [110, 200, 255], gem: [240, 120, 220], collected: null };
  const dir = join(root, 'assets', 'map');
  for (const [kind, glow] of Object.entries(KINDS)) {
    let img = blank(N, N);
    if (glow) {
      paint(img, inEllipse(75, 86, 75, 64), (x, y) => {
        const d = Math.min(1, Math.hypot((x - 75) / 75, (y - 86) / 64));
        return [...glow, Math.min(1, 1.15 * (1 - d) ** 1.1)];
      });
    }
    img = over(img, glow ? onMap : greyOf(onMap));
    write(dir, `cache-${kind}`, img, 50, 50);
  }
  const big = resize(chest, 492, 492);
  write(dir, 'cache-chest', big, 164, 164);
  write(dir, 'cache-chest-collected', greyOf(big), 164, 164);
  console.log('map/cache-{common,crystal,gem,collected}: 50 × 50 dp, map/cache-chest(-collected): 164 × 164 dp');
}

// Mist camps (docs/camps.md): the monster lair (UI Assets/Camp - Monster lair.png), a cave under
// a horned skull. On the map the bigger the camp, the bigger the lair: raiders 42 dp, a warband
// 50 dp, a stronghold 58 dp. A defeated camp is the same lair in grey. The camp card shows it at
// 130 dp (camp-lair). And the lair's monsters (UI Assets/Camp - Lair monsters.png), each cut as
// a square portrait for the camp card's "Who lives here".
const LAIR_SIZES = { raiders: 42, warband: 50, stronghold: 58 };
const LAIR_MONSTERS = {
  brute: [290, 20, 380],
  shaman: [680, 0, 360],
  elder: [200, 400, 380],
  goblin: [980, 300, 400],
};
{
  const lair = square(trim(source('Camp - Monster lair.png'), { min: 20 }));
  const dir = join(root, 'assets', 'map');
  const onMap = resize(lair, 180, 180);
  for (const [kind, dp] of Object.entries(LAIR_SIZES)) {
    write(dir, `camp-${kind}`, onMap, dp, dp);
    write(dir, `camp-${kind}-defeated`, greyOf(onMap, 0.72), dp, dp);
  }
  const big = resize(lair, 390, 390);
  write(dir, 'camp-lair', big, 130, 130);
  write(dir, 'camp-lair-defeated', greyOf(big, 0.72), 130, 130);

  const group = source('Camp - Lair monsters.png');
  const monsters = join(root, 'assets', 'monsters');
  mkdirSync(monsters, { recursive: true });
  for (const [id, [x, y, s]] of Object.entries(LAIR_MONSTERS)) {
    await writePicture(monsters, id, resize(crop(group, x, y, s, s), 192, 192), 64, 64);
  }
  console.log('map/camp-*: 42–58 dp, map/camp-lair(-defeated): 130 dp, monsters/*: 64 × 64 dp');
}

// The marching army on the map: a blue badge with gold swords.
{
  const N = 150;
  const dir = join(root, 'assets', 'map');
  const army = blank(N, N);
  paint(army, inEllipse(75, 75, 60, 60), () => [201, 161, 74]);
  paint(army, inEllipse(75, 75, 54, 54), (x, y) => [Math.round(37 - (y - 21) * 0.1), Math.round(99 - (y - 21) * 0.25), Math.round(201 - (y - 21) * 0.5)]);
  const swords = resize(square(trim(cutNavy(crop(source(UNIT_EXAMPLE), 515, 398, 70, 66)))), 84, 84);
  const placed = blank(N, N);
  for (let y = 0; y < 84; y++) swords.data.copy(placed.data, ((y + 33) * N + 33) * 4, y * 84 * 4, (y + 1) * 84 * 4);
  write(dir, 'march-army', over(army, placed), 40, 40);
  console.log('map/march-army: 40 × 40 dp');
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

// The Ruler screen (app/ruler.tsx). Each hero's banner: the whole figure standing on the stone
// terrace of the profile background (UI Assets/Profile - background.png: the castle, the
// waterfalls and the bridge behind), fading at the bottom into the screen's navy, 314 × 368 dp
// (the background's own width, so nothing scales up). The figure starts 17% down, below a
// phone's camera notch, and its feet stand on the terrace. Then gold pieces drawn here, large and scaled
// down so their edges stay smooth: the level shield, a laurel sprig (the app mirrors it for the
// right side), a compass star for the hero's gift, and a hammer for the buildings tile.
{
  const INK = [28, 35, 64];
  const W = 942;
  const H = 1104;
  const backdrop = dim(crop(source('Profile - background.png'), 0, 120, 941, H), 0.93);
  const dir = join(root, 'assets', 'heroes');
  for (const [hero, def] of Object.entries(HERO_ART)) {
    const figure = trim(source(def.file), { min: 20 });
    const fh = Math.round(H * 0.75);
    const fw = Math.round((figure.width * fh) / figure.height);
    const placed = placeOn(resize(figure, fw, fh), W, H, Math.round((W - fw) / 2), Math.round(H * 0.92) - fh);
    const banner = fadeBottom(over(resize(backdrop, W, H), placed), INK, 0.2);
    await writePicture(dir, `${hero}-banner`, banner, 314, 368, 74);
  }
  console.log('heroes/*-banner: 314 × 368 dp');

  const gold = (h) => (x, y) => {
    const t = y / h;
    return [Math.round(255 - 30 * t), Math.round(222 - 82 * t), Math.round(132 - 92 * t)];
  };
  const ui = join(root, 'assets', 'ui');

  // The shield: gold, with a navy face lighter at the top.
  {
    const w = 208;
    const h = 240;
    const pts = [[8, 22], [104, 6], [200, 22], [200, 120], [186, 166], [150, 204], [104, 234], [58, 204], [22, 166], [8, 120]];
    const inset = (k) => pts.map(([x, y]) => [104 + (x - 104) * k, 118 + (y - 118) * k]);
    const img = blank(w, h);
    paint(img, inPolygon(pts), gold(h));
    paint(img, inPolygon(inset(0.86)), (x, y) => [Math.round(40 - (y / h) * 16), Math.round(62 - (y / h) * 26), Math.round(126 - (y / h) * 50)]);
    paint(img, inPolygon(inset(0.8)), (x, y) => [Math.round(34 - (y / h) * 12), Math.round(52 - (y / h) * 20), Math.round(110 - (y / h) * 44)]);
    write(ui, 'level-shield', img, 52, 60);
  }

  // A laurel sprig, curving up and out from the shield's foot: leaves along a curved stem,
  // alternating sides.
  {
    const w = 104;
    const h = 160;
    const img = blank(w, h);
    const bez = (t) => {
      const [p0, p1, p2] = [[90, 154], [14, 116], [38, 10]];
      const u = 1 - t;
      return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]];
    };
    for (let i = 0; i <= 60; i++) {
      const [x, y] = bez(i / 60);
      paint(img, inEllipse(x, y, 3.2, 3.2), gold(h));
    }
    for (let i = 0; i < 12; i++) {
      const t = 0.1 + Math.floor(i / 2) * 0.155 + (i % 2) * 0.05;
      const [x, y] = bez(t);
      const [nx, ny] = bez(t + 0.01);
      const along = Math.atan2(ny - y, nx - x);
      const side = i % 2 ? 1 : -1;
      const a = along + side * 0.7;
      const len = 32 - Math.floor(i / 2) * 2.4;
      const wid = 8.5;
      const tip = [x + Math.cos(a) * len, y + Math.sin(a) * len];
      const mid = [x + Math.cos(a) * len * 0.45, y + Math.sin(a) * len * 0.45];
      const px = -Math.sin(a) * wid;
      const py = Math.cos(a) * wid;
      paint(img, inPolygon([[x, y], [mid[0] + px, mid[1] + py], tip, [mid[0] - px, mid[1] - py]]), gold(h));
    }
    write(ui, 'laurel', img, 26, 40);
  }

  // A compass star: four long points, four short ones.
  {
    const n = 112;
    const img = blank(n, n);
    const pts = [];
    for (let k = 0; k < 16; k++) {
      const r = k % 4 === 0 ? 54 : k % 4 === 2 ? 30 : 11;
      const a = (k * Math.PI) / 8 - Math.PI / 2;
      pts.push([56 + Math.cos(a) * r, 56 + Math.sin(a) * r]);
    }
    paint(img, inPolygon(pts), gold(n));
    paint(img, inEllipse(56, 56, 7, 7), () => INK);
    write(ui, 'icon-compass', img, 28, 28);
  }

  // A hammer, handle to the lower left.
  {
    const n = 112;
    const img = blank(n, n);
    const quad = ([x0, y0], [x1, y1], half) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const px = (-(y1 - y0) / len) * half;
      const py = ((x1 - x0) / len) * half;
      return [[x0 + px, y0 + py], [x1 + px, y1 + py], [x1 - px, y1 - py], [x0 - px, y0 - py]];
    };
    paint(img, inPolygon(quad([18, 98], [70, 46], 7)), (x, y) => [150, 100, 52]);
    paint(img, inPolygon(quad([46, 26], [94, 74], 15)), gold(n));
    paint(img, inPolygon(quad([46, 26], [58, 38], 15)), (x, y) => gold(n)(x, y + 30));
    write(ui, 'icon-hammer', img, 28, 28);
  }
  console.log('ui/level-shield, ui/laurel, ui/icon-compass, ui/icon-hammer');
}

// The unit screen's template (UI Assets/Template - unit screen.png, 941 × 1672) down to its closing
// ornament (the plain navy under it is left out), and 3-row strips of the plain bands between its
// sections (template rows 866, 1012, 1158 and 1404), which the app stretches to share out a tall
// phone's extra height. The portrait's frame comes from
// cut-unit-art.mjs.
{
  const template = source('Template - unit screen.png');
  const dir = join(root, 'assets', 'kingdom', 'screens');
  await writePicture(dir, 'unit-screen', crop(template, 0, 0, 941, 1536), 314, 512);
  for (const y of [866, 1012, 1158, 1404]) await writePicture(dir, `unit-screen-gap-${y}`, crop(template, 0, y, 941, 3), 314, 1);
  console.log('kingdom/screens/unit-screen, unit-screen-gap-*');
}

for (const [folder, list] of Object.entries(SCENES)) {
  const dir = join(root, 'assets', folder);
  mkdirSync(dir, { recursive: true });
  for (const [name, file] of list) {
    const cut = trim(cutWhite(source(file), BACKGROUND[file]));
    const filled = GAPS[file] ? cutWhite(cut, { ...BACKGROUND[file], from: GAPS[file] }) : cut;
    const image = HALO[file] ? softenHalo(filled, HALO[file]) : filled;
    const w1 = Math.max(1, Math.round((image.width * SCENE_SCALE[folder]) / 3));
    const h1 = Math.max(1, Math.round((image.height * SCENE_SCALE[folder]) / 3));
    write(dir, name, image, w1, h1);
    console.log(`${folder}/${name}: ${w1} × ${h1} dp`);
  }
}
