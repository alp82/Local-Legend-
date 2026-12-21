// Reads just enough of a TrueType font to lay out the card's text: which characters it has, and
// how wide a line comes out. resvg draws the letters but doesn't fit them to a box.

export type Font = {
  /** The width of `text` at `size` pixels (no kerning, so a hair wide). */
  width(text: string, size: number): number;
  has(char: string): boolean;
};

export function readFont(bytes: Uint8Array): Font {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tables = new Map<string, number>();
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + i * 16;
    tables.set(String.fromCharCode(...bytes.subarray(at, at + 4)), view.getUint32(at + 8));
  }
  const table = (tag: string) => {
    const at = tables.get(tag);
    if (at === undefined) throw new Error(`The font has no ${tag} table`);
    return at;
  };
  const unitsPerEm = view.getUint16(table('head') + 18);
  const measured = view.getUint16(table('hhea') + 34);
  const hmtx = table('hmtx');
  const glyphs = characterMap(view, table('cmap'));

  const has = (char: string) => (glyphs.get(char.codePointAt(0)!) ?? 0) !== 0;
  const width = (text: string, size: number) => {
    let units = 0;
    // Glyphs past the last measured one are as wide as it.
    for (const char of text) units += view.getUint16(hmtx + Math.min(glyphs.get(char.codePointAt(0)!) ?? 0, measured - 1) * 4);
    return (units / unitsPerEm) * size;
  };
  return { width, has };
}

/** Code point to glyph, from the font's Unicode subtable (format 4, which every such font has). */
function characterMap(view: DataView, cmap: number): Map<number, number> {
  const map = new Map<number, number>();
  for (let i = 0; i < view.getUint16(cmap + 2); i++) {
    const at = cmap + view.getUint32(cmap + 4 + i * 8 + 4);
    if (view.getUint16(at) !== 4) continue;
    const segments = view.getUint16(at + 6) / 2;
    const ends = at + 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const offsets = deltas + segments * 2;
    for (let s = 0; s < segments; s++) {
      const start = view.getUint16(starts + s * 2);
      const end = view.getUint16(ends + s * 2);
      const delta = view.getUint16(deltas + s * 2);
      const offset = view.getUint16(offsets + s * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        const found = offset === 0 ? c : view.getUint16(offsets + s * 2 + offset + (c - start) * 2);
        const glyph = found === 0 && offset !== 0 ? 0 : (found + delta) & 0xffff;
        if (glyph !== 0) map.set(c, glyph);
      }
    }
    return map;
  }
  throw new Error('The font has no format 4 character map');
}
