// What the loading screen (components/loading-screen.tsx) waits for, shared between it and the map:
// whether the map has drawn, and whether the screen is still up. The map holds its cards back until
// it's gone, so none opens, or sounds, underneath.
import { useSyncExternalStore } from 'react';

type Loading = { up: boolean; mapReady: boolean };

let state: Loading = { up: true, mapReady: false };
const listeners = new Set<() => void>();

function set(next: Partial<Loading>) {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The map has loaded, or can't: either way there's nothing more to wait for. */
export function markMapReady() {
  if (!state.mapReady) set({ mapReady: true });
}

/** The loading screen starts to go. */
export function markLoaded() {
  if (state.up) set({ up: false });
}

export function useLoading(): Loading {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
