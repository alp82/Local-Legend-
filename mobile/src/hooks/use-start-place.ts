// The place a player picked on the map to start from, instead of sharing their location
// (lib/startPlace.ts). Kept on the phone and shared by the map and the detours.
import { useSyncExternalStore } from 'react';

import { getKv, setKv } from '@/lib/db';
import { type LngLat, parsePlace } from '@/lib/startPlace';

const KEY = 'start_place';

let place: LngLat | null | undefined;
const listeners = new Set<() => void>();

/** The picked place, or null when the player hasn't picked one. */
export function startPlace(): LngLat | null {
  if (place === undefined) {
    try {
      place = parsePlace(getKv(KEY));
    } catch {
      place = null;
    }
  }
  return place;
}

export function setStartPlace(next: LngLat | null) {
  place = next;
  try {
    setKv(KEY, next && JSON.stringify(next));
  } catch {
    // Kept in memory this run; picked again next time.
  }
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useStartPlace(): LngLat | null {
  return useSyncExternalStore(subscribe, startPlace, startPlace);
}
