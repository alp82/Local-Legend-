import { useEffect, useSyncExternalStore } from 'react';

import type { HeroId } from '@/lib/heroes';
import { fetchRuler, type Ruler, setRuler, type SetRulerResult } from '@/lib/rulerApi';
import { supabaseConfigError } from '@/lib/supabase';

// One copy of the Ruler for the whole app: the first-launch gate, the top bar's portrait and
// the Ruler screen all read it, so a pick or a rename shows everywhere at once.

type RulerStore = {
  /** undefined until loaded; null when the player hasn't picked a hero yet. */
  ruler: Ruler | null | undefined;
  error: string | null;
};

let store: RulerStore = { ruler: undefined, error: null };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(next: Partial<RulerStore>) {
  store = { ...store, ...next };
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function message(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error && 'message' in error) return String((error as { message: unknown }).message);
  return String(error);
}

/** Loads the Ruler from the server; calls made while one is loading share it. */
export function loadRuler(): Promise<void> {
  if (supabaseConfigError) return Promise.resolve();
  loading ??= fetchRuler()
    .then(
      (ruler) => publish({ ruler, error: null }),
      (e) => publish({ error: message(e) }),
    )
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** Picks the hero and names the Ruler; on success everyone sees the new Ruler. */
export async function saveRuler(hero: HeroId, name: string): Promise<SetRulerResult> {
  const result = await setRuler(hero, name);
  if (result.ok) publish({ ruler: result.ruler, error: null });
  return result;
}

/** The player's Ruler, loaded once on first use. */
export function useRuler() {
  const snapshot = useSyncExternalStore(subscribe, () => store, () => store);
  useEffect(() => {
    if (store.ruler === undefined) void loadRuler();
  }, []);
  return snapshot;
}
