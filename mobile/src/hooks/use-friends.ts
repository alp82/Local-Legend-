import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { errorText } from '@/lib/errors';
import { acceptInvite, type AcceptResult, fetchFriends, type Friends, removeFriend, setShareKingdom } from '@/lib/friendsApi';
import { supabaseConfigError } from '@/lib/supabase';

// One copy of the friends for the whole app: the map, the Ruler screen and the Friends screen all
// read it, so a new friend's castle is on the map at once.

type FriendsStore = { friends: Friends | null; error: string | null };

let store: FriendsStore = { friends: null, error: null };
let loading: Promise<void> | null = null;
let loadedAt = 0;
const listeners = new Set<() => void>();
/** Kingdoms' pictures change once a day, so coming back to the app asks again at most this often. */
const FRESH_MS = 60 * 60 * 1000;

function publish(next: Partial<FriendsStore>) {
  store = { ...store, ...next };
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Loads the friends from the server; calls made while they load share the answer. */
export function loadFriends(): Promise<void> {
  if (supabaseConfigError) return Promise.resolve();
  loading ??= fetchFriends()
    .then(
      (friends) => {
        loadedAt = Date.now();
        publish({ friends, error: null });
      },
      (e) => publish({ error: errorText(e) }),
    )
    .finally(() => {
      loading = null;
    });
  return loading;
}

function loadIfStale() {
  if (!store.friends || Date.now() - loadedAt > FRESH_MS) void loadFriends();
}

/** Accepts an invite, and loads the new friend's kingdom. */
export async function becomeFriends(code: string): Promise<AcceptResult> {
  const r = await acceptInvite(code);
  if (r.ok) await loadFriends();
  return r;
}

/** Ends a friendship; their land leaves the map at once. */
export async function endFriendship(id: string): Promise<void> {
  await removeFriend(id);
  if (store.friends) publish({ friends: { ...store.friends, friends: store.friends.friends.filter((f) => f.id !== id) } });
  void loadFriends();
}

/** Shows or hides the player's kingdom; the switch flips at once, and back if the server refuses. */
export async function shareKingdom(on: boolean): Promise<void> {
  const flip = (shown: boolean) => store.friends && publish({ friends: { ...store.friends, shareKingdom: shown } });
  flip(on);
  try {
    await setShareKingdom(on);
    publish({ error: null });
  } catch (e) {
    flip(!on);
    publish({ error: errorText(e) });
  }
}

/** The player's friends and their kingdoms, loaded on first use and again when the app comes back. */
export function useFriends(enabled = true) {
  const snapshot = useSyncExternalStore(subscribe, () => store, () => store);
  useEffect(() => {
    if (!enabled) return;
    loadIfStale();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && loadIfStale());
    return () => sub.remove();
  }, [enabled]);
  return snapshot;
}
