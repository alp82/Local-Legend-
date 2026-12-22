// Plays the map reveal (lib/mapReveal.ts, docs/map-reveal.md) once for a new player: due after
// the welcome pages, it starts when the map is in front, the hero is chosen and the app knows where
// the player is, or where they picked to start (lib/startPlace.ts). While it's due the map shows
// only streets; while it plays it moves the camera and tells the map screen what to draw at each beat.
//
// Whether it's due is kept on the phone (so a reveal cut short by closing the app plays again)
// and shared like the tutorial's progress.
import type { CameraRef } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { type RefObject, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

import { getKv, setKv } from '@/lib/db';
import { celebrate } from '@/lib/feedback';
import type { FirstMine } from '@/lib/firstMinesApi';
import { watchLiveLocation } from '@/lib/liveLocation';
import { type Curtain, curtain, curtainRadius, MIST_CLOSE_MS, REVEAL_TIMELINE, type RevealPhase, revealBounds } from '@/lib/mapReveal';

const KEY = 'map_reveal';

/**
 * pending: due, not started. later: the player put off picking where to start, so the game goes on
 * and it plays once a place is known. playing: on screen now (kept on the phone as it was before).
 * done: seen or skipped.
 */
export type RevealStatus = 'pending' | 'later' | 'playing' | 'done';

let status: RevealStatus | null = null;
const listeners = new Set<() => void>();

function read(): RevealStatus {
  if (status) return status;
  try {
    const kept = getKv(KEY);
    status = kept === 'pending' || kept === 'later' ? kept : 'done';
  } catch {
    status = 'done';
  }
  return status;
}

function write(next: RevealStatus) {
  if (next === read()) return;
  status = next;
  try {
    if (next !== 'playing') setKv(KEY, next);
  } catch {
    // Only a nicety: at worst the reveal plays again, or not.
  }
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useMapRevealStatus(): RevealStatus {
  return useSyncExternalStore(subscribe, read, read);
}

/** Makes the reveal due: after the welcome pages, or again from the debug screen. */
export function startMapReveal() {
  write('pending');
}

/** No place to play it at, and the player would rather not pick one now: it waits, and the game goes on. */
export function putOffMapReveal() {
  write('later');
}

/** Seen to the end, or skipped: the map is the player's. */
export function finishMapReveal() {
  write('done');
}

/** A last known position younger than this will do. */
const POSITION_MAX_AGE_MS = 5 * 60_000;
/** No position after this long (indoors, or location switched off for the whole phone): it's lost. */
const POSITION_LOST_MS = 12_000;

/**
 * Where the player is, [lng, lat], read once when `on` (location allowed), or null until then.
 * `lost`: the phone can't say. A position that comes in later still counts.
 */
export function usePlayerPosition(on: boolean): { at: [number, number] | null; lost: boolean } {
  const [at, setAt] = useState<[number, number] | null>(null);
  const [lost, setLost] = useState(false);
  const known = at !== null;
  useEffect(() => {
    if (!on || known) return;
    let cancelled = false;
    let stop: (() => void) | null = null;
    const found = (fix: Location.LocationObject) => {
      if (!cancelled) setAt([fix.coords.longitude, fix.coords.latitude]);
    };
    const timer = setTimeout(() => setLost(true), POSITION_LOST_MS);
    (async () => {
      const last = await Location.getLastKnownPositionAsync({ maxAge: POSITION_MAX_AGE_MS }).catch(() => null);
      if (cancelled) return;
      if (last) {
        found(last);
        return;
      }
      stop = watchLiveLocation(found);
      // Switched off for the whole phone: no use waiting. Turned on later, it still counts.
      const services = await Location.hasServicesEnabledAsync().catch(() => true);
      if (!services && !cancelled) setLost(true);
    })();
    return () => {
      cancelled = true;
      stop?.();
      clearTimeout(timer);
    };
  }, [on, known]);
  return { at, lost: on && !known && lost };
}

/** Room left on screen around the marks: the words above, the button below. */
const FRAME_PADDING = { top: 200, bottom: 190, left: 48, right: 48 };

/** The last beat's view: flat, holding the player and every mark, or just the player. */
function frameMarks(cam: CameraRef, at: [number, number], mines: readonly FirstMine[], duration: number) {
  const box = revealBounds(at, mines);
  if (box) cam.fitBounds(box, { padding: FRAME_PADDING, pitch: 0, bearing: 0, duration, easing: 'ease' });
  else cam.easeTo({ center: at, zoom: 15.6, pitch: 0, bearing: 0, duration, easing: 'ease' });
}

export type MapReveal = {
  /** waiting: due, but not started (the hero not chosen yet, or the position unknown). */
  mode: 'off' | 'waiting' | 'playing';
  phase: RevealPhase | null;
  /** How much of the painted land shows: 0 until it washes in, then 1 (the map fades it natively). */
  paint: 0 | 1;
  /** While the Mist closes in: its shape, drawn in place of the usual Mist. */
  curtain: Curtain | null;
  /** True while the usual Mist stays away: before it starts closing in. */
  noMist: boolean;
  /** Whether the "?" marks show. */
  marks: boolean;
  /** The reveal moves the camera: the follow camera must hold still. */
  holdCamera: boolean;
  /** Ends the reveal: at its end, or skipped. */
  finish: () => void;
};

export function useMapReveal({
  due,
  busy,
  at,
  cameraRef,
  mines,
}: {
  /** The map is in front and the hero is chosen. */
  due: boolean;
  /** Something else has the player's attention, like the questions before a walk: it waits. */
  busy: boolean;
  at: [number, number] | null;
  cameraRef: RefObject<CameraRef | null>;
  /** The "?" marks; they may come in late, while the last beat is on. */
  mines: readonly FirstMine[];
}): MapReveal {
  const now = useMapRevealStatus();
  const playing = now === 'playing';
  const pending = now === 'pending' || playing;
  const [phase, setPhase] = useState<RevealPhase | null>(null);
  const [shape, setShape] = useState<Curtain | null>(null);
  const [reduce, setReduce] = useState(false);
  const celebrated = useRef(false);

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((r) => {
        if (!cancelled) setReduce(r);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Starts once everything is ready.
  const canStart = due && !busy && (now === 'pending' || now === 'later') && at !== null;
  useEffect(() => {
    if (canStart) write('playing');
  }, [canStart]);

  // The beats, on a clock.
  useEffect(() => {
    if (!playing) return;
    const timers = REVEAL_TIMELINE.map((s) => setTimeout(() => setPhase(s.phase), s.at));
    return () => timers.forEach(clearTimeout);
  }, [playing]);

  const ms = (d: number) => (reduce ? 0 : d);

  // The camera at each beat: close in on the player, tilt as the painting comes, pull back as
  // the Mist closes. The last beat's view is onMarks's.
  const moveCamera = useEffectEvent((p: RevealPhase) => {
    const cam = cameraRef.current;
    if (!cam || !at) return;
    const tilt = reduce ? 0 : 50;
    if (p === 'streets') cam.jumpTo({ center: at, zoom: 16.6, pitch: 0, bearing: 0 });
    else if (p === 'paint') cam.easeTo({ center: at, zoom: 16.1, pitch: tilt, bearing: reduce ? 0 : -25, duration: ms(3600), easing: 'ease' });
    else if (p === 'mist') cam.easeTo({ center: at, zoom: 15.6, pitch: tilt, bearing: reduce ? 0 : -40, duration: ms(3200), easing: 'ease' });
  });
  useEffect(() => {
    if (playing && phase) moveCamera(phase);
  }, [playing, phase]);

  // The last beat, and marks that come in during it: flat over the player and the marks, with a
  // fanfare the first time there are any.
  const onMarks = useEffectEvent(() => {
    if (!playing || phase !== 'mines') return;
    if (mines.length > 0 && !celebrated.current) {
      celebrated.current = true;
      celebrate('deed');
    }
    const cam = cameraRef.current;
    if (cam && at) frameMarks(cam, at, mines, ms(1800));
  });
  const marksKey = mines.map((m) => m.id).join(',');
  useEffect(() => {
    onMarks();
  }, [marksKey, phase]);

  // The Mist closing in, from past the screen's edge to the player.
  useEffect(() => {
    if (!playing || phase !== 'mist' || !at) return;
    const start = Date.now();
    const timer = setInterval(() => {
      const t = Date.now() - start;
      const k = reduce ? 1 : Math.min(1, t / MIST_CLOSE_MS);
      setShape(curtain(at, curtainRadius(k), t / 1000));
      if (k >= 1) clearInterval(timer);
    }, 50);
    return () => clearInterval(timer);
  }, [playing, phase, at, reduce]);

  const finish = () => {
    // Skipped before the end: go straight to the last view.
    const cam = cameraRef.current;
    if (playing && phase !== 'mines' && cam && at) frameMarks(cam, at, mines, ms(900));
    setPhase(null);
    setShape(null);
    finishMapReveal();
  };

  const early = phase === null || phase === 'streets';
  return {
    mode: !pending ? 'off' : playing ? 'playing' : due ? 'waiting' : 'off',
    phase: playing ? phase : null,
    paint: pending && early ? 0 : 1,
    curtain: playing && phase === 'mist' ? shape : null,
    noMist: pending && (early || phase === 'paint' || (phase === 'mist' && !shape)),
    marks: !pending || phase === 'mines',
    holdCamera: playing,
    finish,
  };
}
