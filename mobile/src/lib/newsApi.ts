// What the app announces once: mines that came onto the player's land and chests (detour
// offers) they opened. The server lists the last 7 days (public.get_news in
// supabase/migrations/*_pockets_and_news.sql); the app remembers which ones it has shown.

import { ensureSession } from './playerState';
import type { Resources } from './rules.generated';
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
export type News = { mines: NewsMine[]; chests: NewsChest[] };

/** One thing to announce. */
export type NewsItem = ({ kind: 'mine' } & NewsMine) | ({ kind: 'chest' } & NewsChest);

/** The keys of what has been shown: "mine:<id>" and "chest:<id>". */
export function newsKey(item: NewsItem): string {
  return `${item.kind}:${item.id}`;
}

/**
 * What to announce from `news`, oldest first, given the keys already shown. `seen` is null on
 * the first run: then nothing is announced (the past week isn't news) and everything is marked
 * seen. Returns the items to show and the keys to remember: only those still in the week's
 * list, so the set never grows past it.
 */
export function pickNews(news: News, seen: string[] | null): { show: NewsItem[]; seen: string[] } {
  const all: NewsItem[] = [
    ...news.mines.map((m) => ({ kind: 'mine' as const, ...m })),
    ...news.chests.map((c) => ({ kind: 'chest' as const, ...c })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const keys = all.map(newsKey);
  if (seen === null) return { show: [], seen: keys };
  const known = new Set(seen);
  return { show: all.filter((i) => !known.has(newsKey(i))), seen: keys };
}

export async function fetchNews(): Promise<News> {
  await ensureSession();
  if (!supabase) throw new Error(supabaseConfigError ?? 'Supabase is not configured.');
  const { data, error } = await supabase.rpc('get_news');
  if (error) throw error;
  return data as unknown as News;
}
