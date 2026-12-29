// "My look" (docs/my-look.md): how a player's kingdom looks on the map. One color for the border of
// their land and their flags, an emblem on the banner beside their castle, and the line their walks
// draw. Everything is free, and nothing here changes how the game plays.
// scripts/generate-look-art.mjs reads the colors and emblems from here, so this file imports nothing.
// The server keeps the same lists (private.look_choices in supabase/migrations/*_my_look.sql).

/**
 * Kingdom colors. `border`: the glow around the land, bright enough over the Mist. `cloth`: the
 * flags, deep enough for a gold emblem. Gold comes first: it's what everyone starts with.
 */
export const LOOK_COLORS = {
  gold: { name: 'Gold', border: '#F4C55A', cloth: '#1C2D66' },
  teal: { name: 'Teal', border: '#35C4B4', cloth: '#0C5A58' },
  coral: { name: 'Coral', border: '#F0705A', cloth: '#8E1B1E' },
  sky: { name: 'Sky', border: '#5AB0F2', cloth: '#1C5596' },
  green: { name: 'Green', border: '#8FD45A', cloth: '#285C27' },
  rose: { name: 'Rose', border: '#F07FBE', cloth: '#86214F' },
  orange: { name: 'Orange', border: '#F59A3E', cloth: '#A4480F' },
  lilac: { name: 'Lilac', border: '#C3A6FF', cloth: '#50308F' },
  silver: { name: 'Silver', border: '#EAF0F8', cloth: '#4A566C' },
} as const;

export const EMBLEMS = {
  crown: 'Crown',
  lion: 'Lion',
  sword: 'Swords',
  tower: 'Castle',
  helm: 'Helmet',
  stallion: 'Stallion',
  halberd: 'Halberd',
  lily: 'Lily',
  wings: 'Wings',
  flame: 'Flame',
  star: 'Star',
  sneaker: 'Winged sneaker',
} as const;

/** Emblems that are gone, and the one that took each one's place. The server still knows them. */
export const OLD_EMBLEMS: Record<string, keyof typeof EMBLEMS> = { pine: 'lily', mountain: 'tower', moon: 'star' };

export type Trail = {
  name: string;
  color: string;
  width: number;
  /** Dots or dashes, in line widths. */
  dash?: readonly [number, number];
  /** A wider line under it: a glow when it's blurred, an edge when it isn't. */
  under?: { color: string; width: number; blur: number; opacity: number };
};

/** The line a walk draws on the map, as MapLibre paints it. */
export const TRAILS = {
  amber: { name: 'Amber', color: '#FF8A00', width: 3 },
  steps: { name: 'Footsteps', color: '#FFFFFF', width: 5, dash: [0.01, 1.9], under: { color: '#1B1230', width: 10, blur: 4, opacity: 0.55 } },
  fire: { name: 'Fire', color: '#FFE28C', width: 3, under: { color: '#FF4218', width: 13, blur: 8, opacity: 0.95 } },
  frost: { name: 'Frost', color: '#F2FBFF', width: 3, under: { color: '#2F9DF0', width: 13, blur: 8, opacity: 0.95 } },
  magic: { name: 'Magic', color: '#F6E8FF', width: 3, under: { color: '#A02BFF', width: 13, blur: 8, opacity: 0.95 } },
  road: { name: 'Golden road', color: '#F4C55A', width: 4, under: { color: '#3D2B1F', width: 7, blur: 0, opacity: 0.9 } },
} as const satisfies Record<string, Trail>;

export type LookColor = keyof typeof LOOK_COLORS;
export type Emblem = keyof typeof EMBLEMS;
export type TrailId = keyof typeof TRAILS;
export type Look = { color: LookColor; emblem: Emblem; trail: TrailId };

export const COLOR_IDS = Object.keys(LOOK_COLORS) as LookColor[];
export const EMBLEM_IDS = Object.keys(EMBLEMS) as Emblem[];
export const TRAIL_IDS = Object.keys(TRAILS) as TrailId[];

/** What everyone starts with. */
export const FIRST_LOOK: Look = { color: 'gold', emblem: 'crown', trail: 'amber' };

const pick = <T extends string>(ids: readonly T[], value: unknown, first: T): T => (ids.includes(value as T) ? (value as T) : first);

/** A look from the server or the phone. A choice this version doesn't know becomes the first one. */
export function readLook(value: unknown): Look {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    color: pick(COLOR_IDS, v.color, FIRST_LOOK.color),
    emblem: pick(EMBLEM_IDS, OLD_EMBLEMS[String(v.emblem)] ?? v.emblem, FIRST_LOOK.emblem),
    trail: pick(TRAIL_IDS, v.trail, FIRST_LOOK.trail),
  };
}

/** Friends' colors by their place in the list, for those who haven't picked one: all but gold. */
const BY_PLACE = COLOR_IDS.slice(1);

/**
 * The color a friend's kingdom shows in: their own pick, unless it's the player's color too. Then,
 * and before they pick, it goes by their place in the list, so nobody's land looks like the player's.
 */
export function friendLookColor(friend: { color: number; look?: { color: string } | null }, mine: LookColor): LookColor {
  const theirs = COLOR_IDS.find((c) => c === friend.look?.color);
  if (theirs && theirs !== mine) return theirs;
  const placed = BY_PLACE[friend.color % BY_PLACE.length];
  return placed === mine ? BY_PLACE[(friend.color + 1) % BY_PLACE.length] : placed;
}
