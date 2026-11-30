// Cuts the HUD and tab bar art out of the painted sources in ../UI Assets/ and writes
// app-sized PNGs (1x, 2x and 3x) to assets/ui/. Built-in modules only. Run from mobile/:
//   node scripts/cut-ui-assets.mjs
//
// - Resource icons: the white background is made transparent.
// - Tab icons and the Ruler portrait: cut from the kingdom mockup, which has no separate
//   files for them yet. Replace the crops with real exports when they exist.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { circleMask, crop, cutNavy, cutWhite, readPng, resize, square, trim, writePng } from './png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const art = join(root, '..', 'UI Assets');
const outDir = join(root, 'assets', 'ui');
const MOCKUP = 'Inside castle view - with building.png';

/** name → [source file, size in dp at 1x, prepare(image) → square image]. */
const ASSETS = {
  'resource-gold': ['Resources - gold.png', 32, (i) => square(trim(cutWhite(i)))],
  'resource-wood': ['Resources - wood.png', 32, (i) => square(trim(cutWhite(i)))],
  'resource-stone': ['Resources - stone.png', 32, (i) => square(trim(cutWhite(i)))],
  'resource-crystal': ['Resources - crystals.png', 32, (i) => square(trim(cutWhite(i)))],
  'resource-gems': ['Resources - gems.png', 32, (i) => square(trim(cutWhite(i)))],
  // Boxes in the 941 × 1672 mockup, tight around each icon so the bar's gold frame stays out.
  'tab-map': [MOCKUP, 34, (i) => square(trim(cutNavy(crop(i, 50, 1560, 122, 76))))],
  'tab-army': [MOCKUP, 34, (i) => square(trim(cutNavy(crop(i, 248, 1556, 74, 82))))],
  'tab-kingdom': [MOCKUP, 34, (i) => square(trim(cutNavy(crop(i, 420, 1560, 100, 74))))],
  'tab-battle': [MOCKUP, 34, (i) => square(trim(cutNavy(crop(i, 606, 1560, 84, 76))))],
  'tab-store': [MOCKUP, 34, (i) => square(trim(cutNavy(crop(i, 782, 1556, 96, 82))))],
  // The face inside the portrait's gold frame.
  'ruler-portrait': [MOCKUP, 60, (i) => circleMask(crop(i, 34, 16, 100, 100))],
};

mkdirSync(outDir, { recursive: true });
const sources = new Map();
for (const [name, [file, size, prepare]] of Object.entries(ASSETS)) {
  if (!sources.has(file)) sources.set(file, readPng(readFileSync(join(art, file))));
  const image = prepare(sources.get(file));
  for (const scale of [1, 2, 3]) {
    const px = size * scale;
    const suffix = scale === 1 ? '' : `@${scale}x`;
    writeFileSync(join(outDir, `${name}${suffix}.png`), writePng(resize(image, px, px)));
  }
  console.log(`${name}: ${size} dp`);
}
