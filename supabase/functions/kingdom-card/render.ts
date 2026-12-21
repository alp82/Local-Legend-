// Turns the kingdom card's SVG into a PNG with resvg, compiled to WebAssembly. The engine and the
// font are unpacked once per running function.

import { initWasm, Resvg } from 'npm:@resvg/resvg-wasm@2.6.2';

import { FONT_BOLD, RESVG_WASM } from './assets.generated.ts';
import { type CardData, cardSvg } from './card.ts';
import { readFont } from './font.ts';

async function unpack(base64: string): Promise<Uint8Array<ArrayBuffer>> {
  const letters = atob(base64);
  const packed = new Uint8Array(letters.length);
  for (let i = 0; i < letters.length; i++) packed[i] = letters.charCodeAt(i);
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function start() {
  const [wasm, font] = await Promise.all([RESVG_WASM, FONT_BOLD].map(unpack));
  await initWasm(wasm);
  return { fontBuffers: [font], font: readFont(font) };
}

let started: ReturnType<typeof start> | null = null;

export async function renderCard(data: CardData): Promise<Uint8Array<ArrayBuffer>> {
  const { fontBuffers, font } = await (started ??= start());
  const resvg = new Resvg(cardSvg(data, font), { font: { fontBuffers, loadSystemFonts: false, defaultFontFamily: 'Lora' } as never });
  const image = resvg.render();
  try {
    return new Uint8Array(image.asPng());
  } finally {
    image.free();
    resvg.free();
  }
}

/** The font the card's text is drawn and measured with. */
export async function cardFont() {
  return (await (started ??= start())).font;
}
