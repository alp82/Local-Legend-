// The heroes a player can pick as their Ruler (docs/heroes.md). In the game the Ruler is
// "<their name> the <hero's title>": Anna the Wayfinder. The abilities are applied by the server
// (supabase/migrations/*_heroes.sql, private.hero_settings); the app words them and mirrors the
// Builder's discount in its cost previews. The pictures are in components/hero-art.ts.

import type { Resources } from './rules.generated';

export const HERO_IDS = ['wayfinder', 'treasurer', 'warden', 'warlord', 'pathfinder', 'builder', 'seer', 'rider'] as const;
export type HeroId = (typeof HERO_IDS)[number];

export type Hero = {
  id: HeroId;
  title: string;
  /** One line on the picker card. */
  ability: string;
  /** The ability in full, for the hero's detail. */
  detail: string;
  /** For which kind of player. */
  forWho: string;
};

export const HEROES: Record<HeroId, Hero> = {
  wayfinder: {
    id: 'wayfinder',
    title: 'Wayfinder',
    ability: '+15% land claimed',
    detail: 'Your walks claim 35 m on each side instead of 30.',
    forWho: 'For explorers',
  },
  treasurer: {
    id: 'treasurer',
    title: 'Treasurer',
    ability: '+15% daily gold',
    detail: 'Your Keep pays 15% more gold every day, even when you don’t walk.',
    forWho: 'For busy routines',
  },
  warden: {
    id: 'warden',
    title: 'Warden',
    ability: 'Defends 10% better',
    detail: 'Your Walls and units at home defend 10% better in the Sunday surge.',
    forWho: 'For steady defenders',
  },
  warlord: {
    id: 'warlord',
    title: 'Warlord',
    ability: '+10% Attack on lairs',
    detail: 'Your armies have 10% more Attack on lairs, and you can lead the charge from 200 m away instead of 100.',
    forWho: 'For raiders',
  },
  pathfinder: {
    id: 'pathfinder',
    title: 'Pathfinder',
    ability: '+2 detours a day',
    detail: 'You get 2 more detours every day, so there are more chests to find.',
    forWho: 'For detour lovers',
  },
  builder: {
    id: 'builder',
    title: 'Builder',
    ability: '−10% wood and stone',
    detail: 'Every building costs 10% less wood and stone.',
    forWho: 'For kingdom builders',
  },
  seer: {
    id: 'seer',
    title: 'Seer',
    ability: 'Sees further into the Mist',
    detail: 'You see 500 m further into the Mist, so you find lairs sooner. Your scouts always come back.',
    forWho: 'For the curious',
  },
  rider: {
    id: 'rider',
    title: 'Rider',
    ability: 'Armies 30% faster',
    detail: 'Your armies and scouts travel 30% faster.',
    forWho: 'For people on the move',
  },
};

/** Who walks the map for the player (components/hero-map-marker.tsx): a man or a woman. */
export type HeroLook = 'hero' | 'heroine';

/** The Rulers painted as women; the others are men. */
const HEROINES: ReadonlySet<HeroId> = new Set(['wayfinder', 'warden', 'pathfinder', 'seer']);

/** The one who looks like the Ruler the player picked. */
export function heroLook(hero: HeroId | null | undefined): HeroLook {
  return hero && HEROINES.has(hero) ? 'heroine' : 'hero';
}

/** "Anna the Wayfinder". */
export function rulerTitle(name: string, hero: HeroId): string {
  return `${name} the ${HEROES[hero].title}`;
}

/** The Builder's share off wood and stone (the server's hero_settings). */
export const BUILDER_DISCOUNT = 0.1;

/** A building's cost after the hero: the Builder pays 10% less wood and stone, rounded. */
export function heroCost(cost: Resources, hero: HeroId | null | undefined): Resources {
  if (hero !== 'builder') return cost;
  return { ...cost, wood: Math.round(cost.wood * (1 - BUILDER_DISCOUNT)), stone: Math.round(cost.stone * (1 - BUILDER_DISCOUNT)) };
}

/** The checks the server makes on a name: 2 to 20 letters, spaces, apostrophes or hyphens. */
export function nameProblem(name: string): string | null {
  const n = name.trim().replace(/\s+/g, ' ');
  if (n.length < 2) return 'At least 2 letters.';
  if (n.length > 20) return 'At most 20 characters.';
  if (/[0-9!"#$%&()*+,./:;<=>?@[\]\\^_`{|}~]/.test(n)) return 'Letters, spaces, apostrophes and hyphens only.';
  if (/^[ '-]|[ '-]$/.test(n)) return 'Start and end with a letter.';
  return null;
}
