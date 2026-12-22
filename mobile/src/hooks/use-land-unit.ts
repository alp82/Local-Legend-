import { useSyncExternalStore } from 'react';

import { getKv, setKv } from '@/lib/db';
import type { LandUnit } from '@/lib/format';

// Acres, or square meters and kilometers: the player's pick, kept on the phone. A tap on the Land
// pill on the map switches it, and so does the Settings page; every screen that shows land follows.

const KEY = 'land_unit';
const listeners = new Set<() => void>();
let unit: LandUnit | null = null;

function read(): LandUnit {
  return (unit ??= getKv(KEY) === 'metric' ? 'metric' : 'acres');
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setLandUnit(next: LandUnit) {
  unit = next;
  setKv(KEY, next);
  for (const l of listeners) l();
}

export function useLandUnit(): LandUnit {
  return useSyncExternalStore(subscribe, read, read);
}
