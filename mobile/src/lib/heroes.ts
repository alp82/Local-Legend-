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
  quote: string;
};

export const HEROES: Record<HeroId, Hero> = {
  wayfinder: {
    id: 'wayfinder',
    title: 'Wayfinder',
    ability: '+15% land claimed',
    detail: 'Your walks claim a 35 m strip on each side instead of 30: about 15% more land from every walk.',
    forWho: 'For explorers',
    quote: 'Every road is a door.',
  },
  treasurer: {
    id: 'treasurer',
    title: 'Treasurer',
    ability: '+15% daily gold',
    detail: 'Your Keep’s daily gold tax is 15% higher, so the kingdom pays you even on busy days.',
    forWho: 'For busy routines',
    quote: 'Coin sleeps; I wake it.',
  },
  warden: {
    id: 'warden',
    title: 'Warden',
    ability: 'Defends 10% better',
    detail: 'Your Walls and garrison defend 10% better against the Mist’s Sunday surge.',
    forWho: 'For steady defenders',
    quote: 'Not one step further.',
  },
  warlord: {
    id: 'warlord',
    title: 'Warlord',
    ability: 'Raids hit 10% harder',
    detail: 'Your armies strike the Mist’s lairs with 10% more Attack, and you lead the charge from 200 m instead of 100.',
    forWho: 'For raiders',
    quote: 'Sound the horns.',
  },
  pathfinder: {
    id: 'pathfinder',
    title: 'Pathfinder',
    ability: '+2 detours a day',
    detail: 'You get 2 more detour offers every day: more caches to find on the way.',
    forWho: 'For detour lovers',
    quote: 'The long way is the best way.',
  },
  builder: {
    id: 'builder',
    title: 'Builder',
    ability: '−10% wood and stone',
    detail: 'Every building costs 10% less wood and stone, the scarcest resources early on.',
    forWho: 'For kingdom builders',
    quote: 'Measure twice, build once.',
  },
  seer: {
    id: 'seer',
    title: 'Seer',
    ability: 'Sees deep into the Mist',
    detail: 'You see 500 m further into the Mist, so hidden lairs show sooner, and your scouts always come back.',
    forWho: 'For the curious',
    quote: 'The Mist has no secrets from me.',
  },
  rider: {
    id: 'rider',
    title: 'Rider',
    ability: 'Armies 30% faster',
    detail: 'Your armies and scouts travel 30% faster, so raids and reports come back sooner.',
    forWho: 'For people on the move',
    quote: 'Why walk when you can roll?',
  },
};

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
