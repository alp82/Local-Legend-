import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { fetchKingdomCard } from '@/lib/friendsApi';
import type { PictureFile } from '@/lib/shareInvite';
import { supabaseConfigError } from '@/lib/supabase';

/** The picture for an invite, ready to show and to send. */
export type CardPicture = PictureFile & { code: string; aspect: number };

type CardStore = { card: CardPicture | null; loading: boolean };

let store: CardStore = { card: null, loading: false };
/** The latest request; an answer to an earlier one is out of date. */
let latest = 0;
const listeners = new Set<() => void>();

function publish(next: Partial<CardStore>) {
  store = { ...store, ...next };
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Keeps the picture on the phone, in a folder named after what's on it, so the same one is never fetched twice. */
async function keep(url: string, request: number): Promise<PictureFile> {
  if (Platform.OS === 'web') return { uri: url, contentUri: url };
  const all = new Directory(Paths.cache, 'kingdom-card');
  const folder = new Directory(all, new URL(url).pathname.split('/').pop()!.replace('.png', ''));
  const file = new File(folder, 'my-kingdom.png');
  if (!file.exists) {
    if (all.exists) all.delete();
    folder.create({ intermediates: true });
    // Under another name until it's complete, so a download cut off halfway is never sent.
    const part = await File.downloadFileAsync(url, new File(folder, `part-${request}.png`));
    await part.move(file, { overwrite: true });
  }
  return { uri: file.uri, contentUri: file.contentUri };
}

/**
 * Asks for the picture as it is now. An invite works without it, so a failure only means there's
 * none.
 */
async function loadKingdomCard(): Promise<void> {
  if (supabaseConfigError) return;
  const request = ++latest;
  publish({ loading: true });
  let card: CardPicture | null = null;
  try {
    const { url, code, width, height } = await fetchKingdomCard();
    card = { ...(await keep(url, request)), code, aspect: width / height };
  } catch (e) {
    console.warn('kingdom card', e);
  }
  if (request === latest) publish({ card, loading: false });
}

/**
 * Takes the picture away while `change` runs, then asks for the new one: a picture with an old code,
 * or with land the player has just hidden, must not be sent.
 */
export async function redrawAfter(change: Promise<unknown>): Promise<void> {
  latest += 1;
  publish({ card: null, loading: true });
  await change.catch(() => {});
  await loadKingdomCard();
}

/** The picture for the player's invite, asked for when the screen opens. */
export function useKingdomCard(): CardStore {
  const snapshot = useSyncExternalStore(subscribe, () => store, () => store);
  useEffect(() => {
    void loadKingdomCard();
  }, []);
  return snapshot;
}
