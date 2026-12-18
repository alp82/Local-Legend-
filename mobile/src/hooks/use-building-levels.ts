import { useEffect, useSyncExternalStore } from 'react';

import { getKv, setKv } from '@/lib/db';
import { fetchKingdom, type Kingdom } from '@/lib/kingdomApi';
import { supabaseConfigError } from '@/lib/supabase';

// The buildings' levels as the kingdom screens last saw them, kept on the phone, for the map:
// its castle looks like the Keep's level, and the Cartographers' Guild widens a walk's strip.
const KEY = 'building_levels';
type Levels = Partial<Kingdom['buildings']>;

let levels: Levels | null | undefined;
const listeners = new Set<() => void>();

function read(): Levels | null {
  if (levels === undefined) {
    try {
      levels = JSON.parse(getKv(KEY) ?? 'null') as Levels | null;
    } catch {
      levels = null;
    }
  }
  return levels;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Keeps the levels a kingdom came with. */
export function rememberBuildingLevels(buildings: Levels) {
  const next = JSON.stringify(buildings);
  if (next === JSON.stringify(read())) return;
  levels = buildings;
  setKv(KEY, next);
  for (const l of listeners) l();
}

/** The buildings' last known levels; asks the server once when the phone has none yet. */
export function useBuildingLevels(): Levels {
  const known = useSyncExternalStore(subscribe, read, read);
  const missing = known === null;
  useEffect(() => {
    if (!missing || supabaseConfigError) return;
    fetchKingdom().then(
      (k) => rememberBuildingLevels(k.kingdom.buildings),
      // Only for looks: the next kingdom load fills it in.
      () => {},
    );
  }, [missing]);
  return known ?? NONE;
}
const NONE: Levels = {};
