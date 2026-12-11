// Reading and writing for the scripts that cut the painted art (cut-ui-assets.mjs,
// cut-unit-art.mjs): sources from ../UI Assets/, and app-sized files at 1x, 2x and 3x.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readPng, resize, writePng } from './png.mjs';

/** mobile/ */
export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const art = join(root, '..', 'UI Assets');

const sources = new Map();
/** A painting from UI Assets/, read once. */
export function source(file) {
  if (!sources.has(file)) sources.set(file, readPng(readFileSync(join(art, file))));
  return sources.get(file);
}

/** Writes `image` as a PNG, `w1` × `h1` dp. */
export function write(dir, name, image, w1, h1) {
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
export async function writePicture(dir, name, image, w1, h1, quality = 84) {
  if (!Jimp) {
    write(dir, name, image, w1, h1);
    return 'png';
  }
  for (const scale of [1, 2, 3]) {
    const suffix = scale === 1 ? '' : `@${scale}x`;
    const px = resize(image, w1 * scale, h1 * scale);
    const jpg = await new Jimp({ data: px.data, width: px.width, height: px.height }).quality(quality).getBufferAsync(Jimp.MIME_JPEG);
    writeFileSync(join(dir, `${name}${suffix}.jpg`), jpg);
  }
  return 'jpg';
}
