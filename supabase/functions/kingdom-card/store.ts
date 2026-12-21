// Keeps each player's kingdom card in the private kingdom-cards bucket, so it's drawn only when
// something on it changes, and gives out links to it that stop working after an hour.
//
// A card's file is named after what's on it. A new invite code, a new day's land or a hidden
// kingdom therefore never finds the old picture, and the old one is deleted once the new one is in.

import { type CardData, DESIGN } from './card.ts';

export const BUCKET = 'kingdom-cards';
export const LINK_SECONDS = 60 * 60;

type Answer<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
/** What this needs of supabase-js's storage. */
export type Bucket = {
  createSignedUrl(path: string, seconds: number): Answer<{ signedUrl: string }>;
  upload(path: string, body: Uint8Array, options: { contentType: string; upsert: boolean; cacheControl: string }): Answer<unknown>;
  list(folder: string): Answer<{ name: string }[]>;
  remove(paths: string[]): Answer<unknown>;
};

export async function cardFile(data: CardData): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([DESIGN, data])));
  const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 40)}.png`;
}

/** A link to the player's card, which `draw` makes if it isn't there yet. */
export async function cardLink(bucket: Bucket, player: string, data: CardData, draw: (data: CardData) => Promise<Uint8Array>): Promise<string> {
  const file = await cardFile(data);
  const path = `${player}/${file}`;

  const kept = await bucket.createSignedUrl(path, LINK_SECONDS);
  if (kept.data) return kept.data.signedUrl;

  const stored = await bucket.upload(path, await draw(data), { contentType: 'image/png', upsert: true, cacheControl: '3600' });
  if (stored.error) throw new Error(`store card: ${stored.error.message}`);
  const link = await bucket.createSignedUrl(path, LINK_SECONDS);
  if (!link.data) throw new Error(`link card: ${link.error?.message}`);

  // A file that stays behind is never linked to again, so failing here is no reason to fail.
  const { data: files } = await bucket.list(player);
  const old = (files ?? []).filter((f) => f.name !== file).map((f) => `${player}/${f.name}`);
  if (old.length > 0) {
    const { error } = await bucket.remove(old);
    if (error) console.error(JSON.stringify({ player, old: old.length, error: error.message }));
  }
  return link.data.signedUrl;
}
