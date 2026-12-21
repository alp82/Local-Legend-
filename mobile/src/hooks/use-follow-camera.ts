// Keeps the map centered on the player while "follow" is on, in JS instead of the
// Camera's native trackUserLocation. The native mode moves the camera from two places
// (the location component and its own location listener) and stacks a new tracking
// listener each time it turns on, which made Recenter jump back and forth.
//
// Follow and the last camera view are saved, so the map opens the way it was left. While `hold`
// is on (the map reveal moves the camera, docs/map-reveal.md) the player's position is kept but
// the camera isn't moved; following picks up from wherever the camera was left.
//
// Without location the map opens at `away` (the castle, or the place the player picked to start),
// and until there's one, on the part of the world their time zone is in.
import type { CameraRef, InitialViewState, ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';

import { getKv, setKv } from '@/lib/db';
import { deviceTimeZone } from '@/lib/economyApi';
import { watchLiveLocation } from '@/lib/liveLocation';
import { type LngLat, ROUGH_ZOOM, roughPlace } from '@/lib/startPlace';

const FOLLOW_KEY = 'map_follow';
const VIEW_KEY = 'map_view';
const DEFAULT_ZOOM = 16;
/** A last known position older than this is skipped, so Recenter doesn't pan to a stale spot first. */
const LAST_KNOWN_MAX_AGE_MS = 2 * 60_000;
/**
 * A drag that leaves you more than this share of the screen from the center stops
 * following. Pinch zoom and rotation keep following.
 */
const BREAK_SHARE = 0.15;
const EASE_MS = 600;
/** How long the camera takes to fly to a place (the castle), and the zoom it lands at. */
const FLY_MS = 1400;
const PLACE_ZOOM = 16.5;

function readSavedView(): { center: LngLat; zoom: number } | null {
  try {
    const v = JSON.parse(getKv(VIEW_KEY) ?? 'null');
    if (!Array.isArray(v?.center) || typeof v.zoom !== 'number') return null;
    // Saved before there was anywhere to open the map (0°, 0°, out at sea): not a view.
    return Math.abs(v.center[0]) < 0.01 && Math.abs(v.center[1]) < 0.01 ? null : v;
  } catch {
    return null;
  }
}

export function useFollowCamera(cameraRef: RefObject<CameraRef | null>, canShowLocation: boolean, hold: boolean, away: LngLat | null) {
  const [follow, setFollowState] = useState(() => getKv(FOLLOW_KEY) !== '0');
  const [opening] = useState<{ view: InitialViewState; placed: boolean }>(() => {
    const saved = readSavedView();
    if (saved) return { view: saved, placed: true };
    if (away) return { view: { center: away, zoom: DEFAULT_ZOOM }, placed: true };
    return { view: { center: roughPlace(deviceTimeZone(), new Date().getTimezoneOffset()), zoom: ROUGH_ZOOM }, placed: false };
  });
  /** The map shows somewhere that means something to the player, not just their part of the world. */
  const placed = useRef(opening.placed);
  const me = useRef<LngLat | null>(null);
  const gesture = useRef(false);
  const held = useRef(hold);
  useEffect(() => {
    held.current = hold;
  }, [hold]);

  const setFollow = (on: boolean) => {
    setFollowState(on);
    setKv(FOLLOW_KEY, on ? 1 : 0);
  };

  useEffect(() => {
    // Not following and a saved view exists: leave the map where it was.
    if (!canShowLocation || (!follow && placed.current)) return;
    let cancelled = false;
    let stop: (() => void) | null = null;
    const move = (p: LngLat) => {
      me.current = p;
      if (held.current) {
        // the camera has a view now: don't jump to the first-launch zoom afterwards
        placed.current = true;
        return;
      }
      if (cancelled || gesture.current) return;
      if (!placed.current) {
        // First launch: the camera is far out, so jump instead of easing.
        placed.current = true;
        cameraRef.current?.jumpTo({ center: p, zoom: DEFAULT_ZOOM });
      } else {
        cameraRef.current?.easeTo({ center: p, duration: EASE_MS });
      }
    };
    (async () => {
      const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS }).catch(() => null);
      if (last) move([last.coords.longitude, last.coords.latitude]);
      if (cancelled || !follow) return;
      stop = watchLiveLocation((l) => move([l.coords.longitude, l.coords.latitude]));
    })().catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [canShowLocation, follow, cameraRef]);

  // No location to follow, and no view kept: open on the player's own place.
  const awayKey = away ? away.join(',') : '';
  const openAway = useEffectEvent(() => {
    if (canShowLocation || placed.current || !away) return;
    placed.current = true;
    if (!held.current) cameraRef.current?.jumpTo({ center: away, zoom: DEFAULT_ZOOM });
  });
  useEffect(() => {
    openAway();
  }, [awayKey, canShowLocation]);

  const onRegionWillChange = (e: { nativeEvent: ViewStateChangeEvent }) => {
    if (e.nativeEvent.userInteraction) gesture.current = true;
  };

  const onRegionDidChange = (e: { nativeEvent: ViewStateChangeEvent }) => {
    const { center, zoom, bounds, userInteraction } = e.nativeEvent;
    if (placed.current) setKv(VIEW_KEY, JSON.stringify({ center, zoom }));
    if (!userInteraction) return;
    gesture.current = false;
    if (!follow || !me.current) return;
    const dx = Math.abs(center[0] - me.current[0]) / Math.max(bounds[2] - bounds[0], 1e-9);
    const dy = Math.abs(center[1] - me.current[1]) / Math.max(bounds[3] - bounds[1], 1e-9);
    if (Math.max(dx, dy) > BREAK_SHARE) setFollow(false);
    // Small drift from a pinch: snap back onto the player.
    else cameraRef.current?.easeTo({ center: me.current, duration: EASE_MS });
  };

  return {
    follow,
    recenter: () => setFollow(true),
    /** Stops following and flies to a place, such as the castle. */
    flyTo: (center: LngLat) => {
      setFollow(false);
      placed.current = true;
      cameraRef.current?.flyTo({ center, zoom: PLACE_ZOOM, duration: FLY_MS });
    },
    initialViewState: opening.view,
    onRegionWillChange,
    onRegionDidChange,
  };
}
