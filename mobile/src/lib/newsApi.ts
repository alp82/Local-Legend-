// What the app announces once: mines that came onto the player's land, chests (detour
// offers) they opened, scouts back with their reports, and deed tiers ready to claim. The server
// lists the last 7 days and the tiers ready now (public.get_news, latest in
// supabase/migrations/*_deeds.sql); the app remembers which ones it has shown.

import { ensureSession } from './playerState';
import type { DeedId, DeedTierId, Resources } from './rules.generated';
import type { ScoutMission } from './scoutsApi';
import { supabase, supabaseConfigError } from './supabase';

export type NewsMine = {
  id: string;
  subtype: string;
  name: string | null;
  lat: number;
  lng: number;
  at: string;
  /** What capturing it paid (through the ledger), or null if it wasn't paid. */
  reward?: { gold: number; wood: number; stone: number; xp: number } | null;
};
export type NewsChest = {
  id: number;
  name: string | null;
  rewardKind: 'common' | 'crystal' | 'gem';
  reward: Partial<Resources>;
  xp: number;
  at: string;
};
/** A scout back from the Mist, with their report; `at` is when they came back. */
export type NewsScout = ScoutMission & { at: string };
/** A deed tier ready to claim; `id` is "<deed>:<tier>" and `at` when the server listed it. */
export type NewsDeed = { id: string; deed: DeedId; tier: DeedTierId; at: string };
export type News = {
  mines: NewsMine[];
  chests: NewsChest[];
  scouts?: NewsScout[];
  /** When the next scout away is due back, or null. */
  nextScoutBackAt?: string | null;
  deeds?: NewsDeed[];
};

export type NewsKind = 'mine' | 'chest' | 'scout' | 'deed';

/** Deed tiers ready to claim, announced together: `ready` lists every one, this one first. */
export type NewsDeeds = { kind: 'deed'; ready: NewsDeed[] } & NewsDeed;

/** One thing to announce. */
export type NewsItem =
  | ({ kind: 'mine' } & NewsMine)
  | ({ kind: 'chest' } & NewsChest)
  | ({ kind: 'scout' } & NewsScout)
  | NewsDeeds;

/** The keys of what has been shown: "mine:<id>", "chest:<id>", "scout:<id>" and "deed:<deed>:<tier>". */
export function newsKey(item: NewsItem): string {
  return `${item.kind}:${item.id}`;
}

/**
 * What to announce from `news`, oldest first, given the keys already shown. `seen` is null on
 * the first run: then nothing is announced (the past week isn't news) and everything is marked
 * seen. Returns the items to show and the keys to remember: only those still in the week's
 * list, so the set never grows past it. With `kinds`, only those kinds are announced and
 * marked; the others' keys are kept as they were, for the screen that shows them. Deed tiers
 * that become ready together are one announcement listing them all.
 */
export function pickNews(news: News, seen: string[] | null, kinds?: readonly NewsKind[]): { show: NewsItem[]; seen: string[] } {
  const all: NewsItem[] = [
    ...news.mines.map((m) => ({ kind: 'mine' as const, ...m })),
    ...news.chests.map((c) => ({ kind: 'chest' as const, ...c })),
    ...(news.scouts ?? []).map((m) => ({ kind: 'scout' as const, ...m })),
    ...(news.deeds ?? []).map((d) => ({ kind: 'deed' as const, ...d, ready: [d] })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const keys = all.map(newsKey);
  if (seen === null) return { show: [], seen: keys };
  const mine = (i: NewsItem) => !kinds || kinds.includes(i.kind);
  const known = new Set(seen);
  const kept = kinds ? seen.filter((k) => !kinds.includes(k.split(':')[0] as NewsKind)) : [];
  const show = all.filter((i) => mine(i) && !known.has(newsKey(i)));
  // Several tiers ready at once are one announcement, where the first of them would be.
  const deeds = show.filter((i): i is NewsDeeds => i.kind === 'deed');
  if (deeds.length > 1) {
    show.splice(show.indexOf(deeds[0]), 1, { ...deeds[0], ready: deeds.flatMap((d) => d.ready) });
    for (const d of deeds.slice(1)) show.splice(show.indexOf(d), 1);
  }
  return { show, seen: [...kept, ...all.filter(mine).map(newsKey)] };
}

export async function fetchNews(): Promise<News> {
  await ensureSession();
  if (!supabase) throw new Error(supabaseConfigError ?? 'Supabase is not configured.');
  const { data, error } = await supabase.rpc('get_news');
  if (error) throw error;
  return data as unknown as News;
}
