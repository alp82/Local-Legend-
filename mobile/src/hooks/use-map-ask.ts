import { useEffect, useEffectEvent } from 'react';

import type { MapPower } from '@/lib/powers';

// A request from another screen to the map: aim a spell, a beacon or the castle there, show today's
// detours to pick one to Lure, show a friend's kingdom, or, from a tapped reminder, open the boss's
// card or the activity bar. The map takes it when it's shown (like the first steps' askTutorial), so a
// request made while it isn't still lands.
export type MapAsk = MapPower | 'castle' | 'detours' | 'boss' | 'activity' | { friend: string };

let ask: MapAsk | null = null;
const listeners = new Set<() => void>();

export function askMap(next: MapAsk) {
  ask = next;
  for (const l of listeners) l();
}

/**
 * Takes the waiting request, if any. Not inside the hook: the React Compiler reads a module
 * variable again where a copy of it is used, so a request read and cleared there arrives as null.
 */
function take(): MapAsk | null {
  const next = ask;
  ask = null;
  return next;
}

/** Calls `fn` with each request, now and later, while mounted. */
export function useMapAsk(fn: (ask: MapAsk) => void) {
  const onAsk = useEffectEvent(fn);
  useEffect(() => {
    const check = () => {
      const next = take();
      if (next !== null) onAsk(next);
    };
    check();
    listeners.add(check);
    return () => {
      listeners.delete(check);
    };
  }, []);
}
