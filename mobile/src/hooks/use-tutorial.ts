import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';

import { getKv, setKv } from '@/lib/db';
import {
  currentStep,
  NO_TUTORIAL,
  parseProgress,
  type Seen,
  type TutorialPlace,
  type TutorialProgress,
  type TutorialStep,
  withSeen,
} from '@/lib/tutorial';

// The tutorial's progress (lib/tutorial.ts), kept on the phone under one key and shared by every
// screen: the tab bar shows the step, the screens report what they see and point at what to tap.
const KEY = 'tutorial';
/** Set once the welcome pages were shown, so they show once per install. */
const WELCOME_KEY = 'welcome_seen';

let progress: TutorialProgress | null = null;
const listeners = new Set<() => void>();

function read(): TutorialProgress {
  if (progress) return progress;
  try {
    progress = parseProgress(getKv(KEY));
  } catch {
    progress = NO_TUTORIAL;
  }
  return progress;
}

function write(next: TutorialProgress) {
  if (next === progress) return;
  progress = next;
  try {
    setKv(KEY, JSON.stringify(next));
  } catch {
    // Only a nicety: a write that fails is tried again on the next change.
  }
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useTutorial(): TutorialProgress {
  return useSyncExternalStore(subscribe, read, read);
}

/** The step to do now, or null when the tutorial isn't running (not started, all done, or skipped). */
export function useTutorialStep(): TutorialStep | null {
  const p = useTutorial();
  return p.on && !p.finished ? currentStep(p.done) : null;
}

/** Starts the first steps: after the welcome pages, or again from the debug screen. */
export function startTutorial() {
  write({ on: true, done: [], finished: false });
}

/** Done with the closing card, or skipped: the steps stop for good. */
export function finishTutorial() {
  write({ ...read(), finished: true });
}

/** A screen's report of what it sees; ticks off any step that shows done. */
export function reportTutorial(seen: Seen) {
  write(withSeen(read(), seen));
}

/** Reports `seen` whenever it changes, while `enabled`. Pass a stable key of what matters. */
export function useReportTutorial(seen: Seen | null, key: string) {
  useEffect(() => {
    if (seen) reportTutorial(seen);
    // The key says when `seen` changed; the object itself is new every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

export function welcomeSeen(): boolean {
  try {
    return getKv(WELCOME_KEY) === '1';
  } catch {
    return false;
  }
}

export function setWelcomeSeen() {
  try {
    setKv(WELCOME_KEY, 1);
  } catch {
    // Shown again next launch at worst.
  }
}

// A request from the tab bar's button to a screen: open the lairs on the map. A screen takes it
// when it's shown (`takeTutorialAsk`), so a request made before the screen mounts still lands.
type Ask = { place: TutorialPlace; what: 'lairs' };
let ask: Ask | null = null;
const askListeners = new Set<() => void>();

export function askTutorial(next: Ask) {
  ask = next;
  for (const l of askListeners) l();
}

/** Calls `fn` with each request for `place`, now and later, while mounted. */
export function useTutorialAsk(place: TutorialPlace, fn: (what: Ask['what']) => void) {
  const onAsk = useEffectEvent(fn);
  useEffect(() => {
    const check = () => {
      if (ask?.place !== place) return;
      const what = ask.what;
      ask = null;
      onAsk(what);
    };
    check();
    askListeners.add(check);
    return () => {
      askListeners.delete(check);
    };
  }, [place]);
}
