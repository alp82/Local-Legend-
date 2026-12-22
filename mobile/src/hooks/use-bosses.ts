import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { type Artifact, type Bosses, fetchBosses, findBossPlace } from '@/lib/bossApi';
import { errorText } from '@/lib/errors';
import { supabaseConfigError } from '@/lib/supabase';

// One copy of the weekend's boss for the whole app: the map, the activity bar and the Ruler's
// artifacts all read it.
//
// The boss itself comes at once. Its place needs the map around the castle, which loads a few areas
// at a time the first time anyone plays there, so while it's not ready the app keeps asking.

type BossStore = { bosses: Bosses | null; error: string | null };

let store: BossStore = { bosses: null, error: null };
let loading: Promise<void> | null = null;
let loadedAt = 0;
/** Where to look for its place without a castle: where the player is, or the place they picked. */
let place: [number, number] | null = null;
const listeners = new Set<() => void>();

/** The Attack changes with every recruit, so coming back to a screen asks again after this. */
const FRESH_MS = 20_000;
const LOADING_RETRY_MS = 1500;
const LOADING_TRIES = 14;

function publish(next: Partial<BossStore>) {
  store = { ...store, ...next };
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function load() {
  try {
    let bosses = await fetchBosses(place);
    publish({ bosses, error: null });
    for (let i = 0; i < LOADING_TRIES && !bosses.ready && !bosses.needsPlace; i++) {
      if (i > 0) await new Promise((resolve) => setTimeout(resolve, LOADING_RETRY_MS));
      bosses = await findBossPlace(place);
      publish({ bosses, error: null });
    }
    loadedAt = Date.now();
  } catch (e) {
    publish({ error: errorText(e) });
  }
}

/** Loads the weekend's boss; calls made while it loads share the answer. */
export function loadBosses(): Promise<void> {
  if (supabaseConfigError) return Promise.resolve();
  loading ??= load().finally(() => {
    loading = null;
  });
  return loading;
}

function loadIfStale() {
  const b = store.bosses;
  if (!b || Date.now() - loadedAt > FRESH_MS || Date.now() >= Date.parse(b.closesAt)) void loadBosses();
}

/** After a fight or a merge: what the server sent back. */
export function setBosses(bosses: Bosses) {
  loadedAt = Date.now();
  publish({ bosses, error: null });
}

export function setArtifacts(artifacts: Artifact[]) {
  if (store.bosses) publish({ bosses: { ...store.bosses, artifacts } });
}

/**
 * The weekend's boss, loaded on first use, when `active` turns true (the screen came into view) and
 * when the app comes back. `at` is where a player without a castle is.
 */
export function useBosses(active = true, at: [number, number] | null = null) {
  const snapshot = useSyncExternalStore(subscribe, () => store, () => store);
  const [lng, lat] = at ?? [null, null];
  const needsPlace = snapshot.bosses?.needsPlace ?? false;
  useEffect(() => {
    if (!active) return;
    loadIfStale();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && loadIfStale());
    return () => sub.remove();
  }, [active]);
  useEffect(() => {
    if (lng === null || lat === null) return;
    place = [lng, lat];
    if (active && needsPlace) void loadBosses();
  }, [active, needsPlace, lng, lat]);
  return snapshot;
}

/** The time, once a minute: enough for "Leaves in 5 hours", and for a boss that comes or goes. */
export function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const t = setInterval(tick, 60_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && tick());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, []);
  return now;
}
