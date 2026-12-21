// The kingdom card (docs/friends.md): the picture that goes with a friend invite, as SVG. On the
// left the shape of the player's land in gold on parchment, with their castle; on the right who
// they are, how far they've come, and the invite code in large letters.
//
// Cards get passed on to people the player doesn't know, so this draws only what a friend would
// see, and nothing that says where it is: no streets, no names of places, no scale, no coordinates.
// Pure, so it can be tested without a server; render.ts turns the SVG into a PNG.

import { rules } from '../_shared/rules.generated.ts';
import { CASTLE_ASPECT, CASTLES, ICON } from './assets.generated.ts';
import type { Font } from './font.ts';

/** The size chat apps show link previews at. */
export const CARD_W = 1200;
export const CARD_H = 630;
/** Raise it when the drawing changes, so stored cards are drawn again. */
export const DESIGN = 1;

type Ring = [number, number][];
type Outline = { features: { geometry: { type: string; coordinates: Ring[] } }[] };

/** What public.get_kingdom_card returns. */
export type CardData = {
  code: string;
  /** Null until they name their Ruler. */
  name: string | null;
  /** Null when the player keeps their kingdom hidden. */
  kingdom: {
    hero: string | null;
    rulerLevel: number;
    keepLevel: number;
    areaM2: number;
    castle: [number, number] | null;
    outline: Outline;
  } | null;
};

/** The parchment the land is drawn on, and the room the land may fill on it (its shallows go beyond). */
const MAP = { x: 30, y: 30, w: 716, h: 570 };
const LAND = { x: 92, y: 104, w: 592, h: 436 };
/** The middle and the width of the column of text. */
const TEXT = { x: 960, w: 376 };

const INK = '#3d2b1f';

/** Text for an SVG: a player's name can hold anything. */
export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** The name as the font can draw it, without emoji and letters it doesn't have; null if none is left. */
export function drawableName(name: string | null, font: Font): string | null {
  const left = [...(name ?? '')]
    .filter((c) => font.has(c))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return /[\p{L}\p{N}]/u.test(left) ? left : null;
}

/** "about 14 acres", as `acres` in mobile/src/lib/format.ts. */
export function acres(m2: number): string {
  const a = m2 / 4046.8564224;
  const shown = a < 10 ? Math.round(a * 10) / 10 : Math.round(a);
  return shown === 1 ? '1 acre' : `${shown.toLocaleString('en-US', { maximumFractionDigits: 1 })} acres`;
}

/** Which of the Keep's paintings a level shows, as `artTier` in mobile/src/lib/kingdom.ts. */
function castleTier(keepLevel: number): 0 | 1 | 2 {
  if (keepLevel <= 1) return 0;
  return keepLevel > (rules.buildings.keep.maxLevel + 1) / 2 ? 2 : 1;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const around = (rings: Ring[]): Box => {
  const xs = rings.flatMap((r) => r.map((p) => p[0]));
  const ys = rings.flatMap((r) => r.map((p) => p[1]));
  return { x0: xs.reduce((a, b) => Math.min(a, b)), y0: ys.reduce((a, b) => Math.min(a, b)), x1: xs.reduce((a, b) => Math.max(a, b)), y1: ys.reduce((a, b) => Math.max(a, b)) };
};
const union = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const span = (b: Box) => Math.max(b.x1 - b.x0, b.y1 - b.y0);

/**
 * The land as shapes on the card, filling its room, and where the castle stands on it. The biggest
 * area comes first. Areas far from it (a walk on holiday) are left out: fitting them in would shrink
 * the kingdom to a dot.
 */
export function placeLand(outline: Outline, castle: [number, number]): { areas: Ring[][]; castle: [number, number] } | null {
  const squeeze = Math.cos((castle[1] * Math.PI) / 180);
  const flat = ([lng, lat]: [number, number]): [number, number] => [(lng - castle[0]) * squeeze, castle[1] - lat];
  const all = outline.features
    .filter((f) => f.geometry.type === 'Polygon' && f.geometry.coordinates.length > 0)
    .map((f) => f.geometry.coordinates.map((ring) => ring.map(flat)));
  if (all.length === 0) return null;

  const main = around(all[0]);
  let view = main;
  const kept = all.filter((area, i) => {
    const wider = union(view, around(area));
    if (i > 0 && span(wider) > span(main) * 1.8) return false;
    view = wider;
    return true;
  });

  const size = { w: Math.max(view.x1 - view.x0, 1e-9), h: Math.max(view.y1 - view.y0, 1e-9) };
  const scale = Math.min(LAND.w / size.w, LAND.h / size.h);
  const place = ([x, y]: [number, number]): [number, number] => [
    LAND.x + (LAND.w - size.w * scale) / 2 + (x - view.x0) * scale,
    LAND.y + (LAND.h - size.h * scale) / 2 + (y - view.y0) * scale,
  ];
  return { areas: kept.map((area) => area.map((ring) => ring.map(place))), castle: place([0, 0]) };
}

const n = (v: number) => (Math.round(v * 10) / 10).toString();

/** A closed line through the middle of each side, bending at the corners, as if drawn by hand. */
function softRing(ring: Ring): string {
  const points = ring.slice(0, -1);
  const middle = (i: number) => {
    const a = points[i % points.length];
    const b = points[(i + 1) % points.length];
    return `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
  };
  return `M${middle(points.length - 1)}${points.map((p, i) => `Q${n(p[0])} ${n(p[1])} ${middle(i)}`).join('')}Z`;
}

function text(font: Font, content: string, o: { y: number; size: number; fill: string; spacing?: number; maxW?: number }): string {
  const spacing = o.spacing ?? 0;
  const natural = font.width(content, o.size) + spacing * ([...content].length - 1);
  const size = o.size * Math.min(1, (o.maxW ?? TEXT.w) / natural);
  // letter-spacing also trails the last letter, which would push centered text left.
  return `<text x="${n(TEXT.x + spacing / 2)}" y="${o.y}" font-size="${n(size)}" fill="${o.fill}" text-anchor="middle"${spacing ? ` letter-spacing="${spacing}"` : ''}>${escapeXml(content)}</text>`;
}

const png = (base64: string) => `data:image/png;base64,${base64}`;

/** The castle, standing on `[x, y]`, kept clear of the parchment's edge. */
function castleImage(tier: 0 | 1 | 2, [x, y]: [number, number], w: number): string {
  const h = w * CASTLE_ASPECT[tier];
  const left = Math.min(Math.max(x - w / 2, MAP.x + 14), MAP.x + MAP.w - 14 - w);
  const top = Math.min(Math.max(y - h * 0.82, MAP.y + 14), MAP.y + MAP.h - 14 - h);
  return `<image x="${n(left)}" y="${n(top)}" width="${n(w)}" height="${n(h)}" href="${png(CASTLES[tier])}"/>`;
}

/** The island a castle stands on when there's no land to show: the same for everyone. */
const ISLAND: Ring = [[-262, 6], [-206, -58], [-96, -84], [30, -92], [150, -78], [240, -34], [268, 22], [204, 74], [84, 100], [-52, 96], [-178, 68], [-262, 6]];

/** Land in gold with an inked coast, and lighter lines around it like an old chart's shallows. */
function coast(d: string): string {
  const shallows = [[58, 0.1], [38, 0.13], [20, 0.18]].map(
    ([w, o]) => `<path d="${d}" fill="none" stroke="#9a6a2f" stroke-opacity="${o}" stroke-width="${w}" stroke-linejoin="round"/>`,
  );
  return `${shallows.join('\n')}
<path d="${d}" fill="url(#gold)" fill-rule="evenodd" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
<path d="${d}" fill="none" stroke="#fff3c4" stroke-opacity="0.8" stroke-width="1.6" stroke-linejoin="round"/>`;
}

/** A compass rose, faint, in the parchment's corner. */
function compass(x: number, y: number): string {
  const point = (turn: number, r: number) => {
    const at = (angle: number, d: number) => `${n(x + Math.sin(angle) * d)} ${n(y - Math.cos(angle) * d)}`;
    const a = (turn * Math.PI) / 4;
    const side = (s: number, fill: number) => `<path d="M${n(x)} ${n(y)}L${at(a + (s * Math.PI) / 8, r * 0.3)}L${at(a, r)}Z" fill="${INK}" fill-opacity="${fill}"/>`;
    return side(-1, 0.12) + side(1, 0.3);
  };
  return `<circle cx="${n(x)}" cy="${n(y)}" r="37" fill="none" stroke="${INK}" stroke-opacity="0.34" stroke-width="1.6"/><circle cx="${n(x)}" cy="${n(y)}" r="32" fill="none" stroke="${INK}" stroke-opacity="0.34" stroke-width="0.8"/>${[1, 3, 5, 7].map((t) => point(t, 30)).join('')}${[0, 2, 4, 6].map((t) => point(t, 46)).join('')}`;
}

/** The land, or a castle alone when there is none to show. */
function drawing(data: CardData): string {
  const k = data.kingdom;
  const land = k?.castle ? placeLand(k.outline, k.castle) : null;
  if (!k || !land) {
    // Hidden, or nothing claimed yet. A hidden kingdom's castle says nothing about its Keep.
    const middle: [number, number] = [MAP.x + MAP.w / 2, MAP.y + MAP.h / 2 + 96];
    const island = softRing(ISLAND.map(([x, y]) => [middle[0] + x, middle[1] + y]));
    return `${coast(island)}
${castleImage(k ? castleTier(k.keepLevel) : 2, [middle[0], middle[1] + 8], 330)}`;
  }
  return `${coast(land.areas.map((area) => area.map(softRing).join('')).join(''))}
${castleImage(castleTier(k.keepLevel), land.castle, 170)}`;
}

/** The card as SVG. No clip paths, filters or see-through groups: each one costs resvg a whole extra layer. */
export function cardSvg(data: CardData, font: Font): string {
  const k = data.kingdom;
  const name = drawableName(data.name, font);
  const title = k?.hero ? `the ${k.hero[0].toUpperCase()}${k.hero.slice(1)}` : null;
  const code = `${data.code.slice(0, 4)}-${data.code.slice(4)}`;
  const facts = k && [k.areaM2 > 0 ? `${acres(k.areaM2)} claimed on foot` : 'A kingdom about to begin', `Ruler Lv ${k.rulerLevel}  ·  Keep Lv ${k.keepLevel}`];

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}" font-family="Lora" font-weight="700">
<defs>
<radialGradient id="paper" cx="0.5" cy="0.46" r="0.78"><stop offset="0" stop-color="#f6ebc9"/><stop offset="0.62" stop-color="#e8d5a6"/><stop offset="1" stop-color="#bd9a5f"/></radialGradient>
<linearGradient id="gold" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="0.55" stop-color="#f0b93c"/><stop offset="1" stop-color="#d08f22"/></linearGradient>
</defs>
<rect width="${CARD_W}" height="${CARD_H}" fill="#10253d"/>
<rect x="12" y="12" width="${CARD_W - 24}" height="${CARD_H - 24}" rx="26" fill="none" stroke="#c9a14a" stroke-width="3"/>
<rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${MAP.h}" rx="18" fill="url(#paper)"/>
${compass(MAP.x + 72, MAP.y + MAP.h - 72)}
${drawing(data)}
<rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${MAP.h}" rx="18" fill="none" stroke="#c9a14a" stroke-width="3"/>
<rect x="${MAP.x + 10}" y="${MAP.y + 10}" width="${MAP.w - 20}" height="${MAP.h - 20}" rx="11" fill="none" stroke="${INK}" stroke-opacity="0.35" stroke-width="1.5"/>
<image x="${TEXT.x - 44}" y="42" width="88" height="88" href="${png(ICON)}"/>
<rect x="${TEXT.x - 44}" y="42" width="88" height="88" rx="20" fill="none" stroke="#c9a14a" stroke-width="2.5"/>
${text(font, 'SNEAKERS & SWORDS', { y: 164, size: 24, fill: '#e8c46a', spacing: 3 })}
${text(font, name ?? 'A new Ruler', { y: title ? 236 : 252, size: 54, fill: '#f6e7c1' })}
${title ? text(font, title, { y: 276, size: 30, fill: '#e8c46a' }) : ''}
${facts ? facts.map((f, i) => text(font, f, { y: 326 + i * 34, size: 24, fill: '#e6eaf2' })).join('\n') : ''}
<path d="M${TEXT.x - 150} 392H${TEXT.x + 150}" stroke="#c9a14a" stroke-opacity="0.55" stroke-width="2"/>
${text(font, 'JOIN MY KINGDOM', { y: 440, size: 26, fill: '#e8c46a', spacing: 2.5 })}
<rect x="${TEXT.x - TEXT.w / 2}" y="462" width="${TEXT.w}" height="84" rx="16" fill="#0d1f33" stroke="#e8c46a" stroke-width="2.5"/>
${text(font, code, { y: 523, size: 56, fill: '#f6e7c1', spacing: 4, maxW: TEXT.w - 36 })}
${text(font, 'Enter it under Friends in the app', { y: 583, size: 21, fill: '#a3acc0' })}
</svg>`;
}
