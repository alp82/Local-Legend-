// The map screen's live location, shared: the follow camera (hooks/use-follow-camera.ts) and the
// hero on the map (components/hero-map-marker.tsx) listen to one foreground subscription, so
// drawing the hero asks the phone for no extra fixes. The walk tracking (lib/tracking.ts) is
// separate: it runs in the background and records the walk.
import * as Location from 'expo-location';

/**
 * The same request the follow camera always made: a fix a second at most, every 2 m. It never asks
 * to turn the phone's location on (turnOnLocation in lib/tracking.ts says why); with it off, the
 * fixes start once the player turns it on.
 */
const OPTIONS: Location.LocationOptions = {
  accuracy: Location.Accuracy.High,
  distanceInterval: 2,
  timeInterval: 1000,
  mayShowUserSettingsDialog: false,
};

type Listener = (location: Location.LocationObject) => void;

const listeners = new Set<Listener>();
let subscription: Location.LocationSubscription | null = null;
let starting: Promise<void> | null = null;

function start() {
  if (subscription || starting) return;
  starting = Location.watchPositionAsync(OPTIONS, (l) => {
    for (const fn of listeners) fn(l);
  })
    .then((sub) => {
      // Everyone left while it was starting.
      if (listeners.size === 0) sub.remove();
      else subscription = sub;
    })
    // No permission, say: the next listener tries again.
    .catch(() => {})
    .finally(() => {
      starting = null;
    });
}

/** Calls `listener` with each new fix until the returned function is called. */
export function watchLiveLocation(listener: Listener): () => void {
  listeners.add(listener);
  start();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && subscription) {
      subscription.remove();
      subscription = null;
    }
  };
}
