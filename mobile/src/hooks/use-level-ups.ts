import { useEffect, useSyncExternalStore } from 'react';

import { getKv, setKv } from '@/lib/db';

// The highest Ruler level the player has been congratulated on, shared by the map and the kingdom
// (a walk, a mine, a raid and a building can each bring a level) and kept across launches.
const KEY = 'level_shown';

let shown: number | null | undefined;
const listeners = new Set<() => void>();

function read(): number | null {
  if (shown === undefined) {
    try {
      shown = Number(getKv(KEY)) || null;
    } catch {
      shown = null;
    }
  }
  return shown;
}

function show(level: number) {
  shown = level;
  try {
    setKv(KEY, level);
  } catch {
    // Congratulated again next launch at worst.
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * A Ruler level gained and not yet celebrated: the level now, and the one before it that was last
 * celebrated (several can come at once). The first level ever seen on a phone isn't news, and a
 * screen that still has an older level shows nothing. `dismiss` marks it celebrated.
 */
export function useLevelUps(level: number | undefined): { up: { from: number; to: number } | null; dismiss: () => void } {
  const last = useSyncExternalStore(subscribe, read, read);
  const first = last === null && level !== undefined ? level : null;
  useEffect(() => {
    if (first !== null) show(first);
  }, [first]);
  const up = last !== null && level !== undefined && level > last ? { from: last, to: level } : null;
  return { up, dismiss: () => up && show(up.to) };
}
