import { useEffect, useEffectEvent } from 'react';

import type { MapPower } from '@/lib/powers';

// A request from the Kingdom to the map: aim a spell or a beacon there, or show today's detours to
// pick one to Lure. The map takes it when it's shown (like the first steps' askTutorial), so a
// request made while it isn't still lands.
export type MapAsk = MapPower | 'detours';

let ask: MapAsk | null = null;
const listeners = new Set<() => void>();

export function askMap(next: MapAsk) {
  ask = next;
  for (const l of listeners) l();
}

/** Calls `fn` with each request, now and later, while mounted. */
export function useMapAsk(fn: (ask: MapAsk) => void) {
  const onAsk = useEffectEvent(fn);
  useEffect(() => {
    const check = () => {
      if (ask === null) return;
      const next = ask;
      ask = null;
      onAsk(next);
    };
    check();
    listeners.add(check);
    return () => {
      listeners.delete(check);
    };
  }, []);
}
