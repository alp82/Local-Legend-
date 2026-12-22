import { useEffect, useSyncExternalStore } from 'react';

import { getKv, setKv } from '@/lib/db';
import { errorText } from '@/lib/errors';
import { FIRST_LOOK, type Look, readLook } from '@/lib/look';
import { fetchLook, saveLook } from '@/lib/lookApi';
import { supabaseConfigError } from '@/lib/supabase';

// One copy of the player's look for the whole app: the map, the Ruler screen and My look all read
// it. A choice shows at once and is kept on the phone, so the map starts in the right colors and a
// choice made without a connection is sent the next time.

type LookStore = {
  look: Look;
  /** Why the latest choice isn't saved yet. */
  error: string | null;
};

const KEY = 'look';
/** Set while the server doesn't have the latest choice. */
const UNSENT_KEY = 'look.unsent';

let store: LookStore | null = null;
let loaded = false;
let busy: Promise<void> | null = null;
const listeners = new Set<() => void>();

function kept(): Look {
  try {
    return readLook(JSON.parse(getKv(KEY) ?? 'null'));
  } catch {
    return FIRST_LOOK;
  }
}

function read(): LookStore {
  return (store ??= { look: kept(), error: null });
}

function publish(next: Partial<LookStore>) {
  store = { ...read(), ...next };
  if (next.look) setKv(KEY, JSON.stringify(next.look));
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const unsent = () => getKv(UNSENT_KEY) === '1';

/** Sends the latest choice until the server has it, or else gets the server's. One at a time. */
async function sync() {
  if (!unsent()) {
    const saved = await fetchLook();
    // A choice made while it loaded wins.
    if (!unsent()) publish({ look: saved ?? FIRST_LOOK, error: null });
  }
  while (unsent()) {
    const sending = read().look;
    await saveLook(sending);
    if (read().look === sending) setKv(UNSENT_KEY, '0');
  }
  loaded = true;
  if (read().error) publish({ error: null });
}

function syncOnce() {
  if (supabaseConfigError) return;
  busy ??= sync()
    .catch((e) => {
      // Without a choice waiting, the look kept on the phone does until next time.
      if (unsent()) publish({ error: errorText(e) });
    })
    .finally(() => {
      busy = null;
    });
}

/** Changes part of the look: at once here, then on the server. */
export function changeLook(change: Partial<Look>) {
  setKv(UNSENT_KEY, '1');
  publish({ look: { ...read().look, ...change } });
  syncOnce();
}

/** The player's look, checked with the server on first use. */
export function useLook(): LookStore {
  const snapshot = useSyncExternalStore(subscribe, read, read);
  useEffect(() => {
    if (!loaded) syncOnce();
  }, []);
  return snapshot;
}
