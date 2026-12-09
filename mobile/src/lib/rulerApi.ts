// Contract between the app and the server for the Ruler: the hero the player picked and their
// name. Server side: supabase/migrations/*_heroes.sql (get_ruler, set_ruler, and the ruler in
// get_economy and get_kingdom). docs/heroes.md has the rules.

import type { HeroId } from './heroes';
import type { Resources } from './rules.generated';
import { client, withRetries } from './kingdomApi';
import { ensureSession } from './playerState';

export type Ruler = {
  hero: HeroId;
  title: string;
  name: string;
  /** The hero can be changed once a season. */
  canChangeHero: boolean;
  /** When the next season starts (YYYY-MM-DD). */
  nextHeroChangeOn: string;
};

export type SetRulerResult =
  | { ok: true; ruler: Ruler }
  | { ok: false; reason: 'bad_name' }
  | { ok: false; reason: 'hero_locked'; nextHeroChangeOn: string };

/** The player's Ruler, or null before they pick a hero. */
export async function fetchRuler(): Promise<Ruler | null> {
  await ensureSession();
  const { data, error } = await client().rpc('get_ruler');
  if (error) throw error;
  return (data as Ruler | null) ?? null;
}

/** Picks the hero and names the Ruler. Setting the same values twice is harmless, so retries are safe. */
export async function setRuler(hero: HeroId, name: string): Promise<SetRulerResult> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('set_ruler', { p_hero: hero, p_name: name });
    if (error) throw error;
    return data as SetRulerResult;
  });
}

/** The Ruler screen's figures: what arrives each day without walking, and the all-time record. */
export type RulerStats = {
  /** The Keep tax and the mines' output, a game day. Crystal and gems come only from walking. */
  incomePerDay: Resources;
  totalKm: number;
  /** All the land ever held, counting what a surge took back. */
  discoveredM2: number;
  chestsFound: number;
};

export async function fetchRulerStats(): Promise<RulerStats> {
  await ensureSession();
  return withRetries(async () => {
    const { data, error } = await client().rpc('get_ruler_stats');
    if (error) throw error;
    return data as RulerStats;
  });
}
