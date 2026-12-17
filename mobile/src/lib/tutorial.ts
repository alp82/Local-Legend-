// The first steps a new player is walked through after the welcome pages (docs/tutorial.md):
// build a Barracks, recruit Pikemen, build the Walls, claim land on a walk, and raid a lair.
// Each step is done once the game shows it done, whatever the order, so a player who walks
// first finds that step already ticked. Screens report what they see (`Seen`); this file decides
// which steps that finishes. hooks/use-tutorial.ts keeps the progress on the phone.

/** The tabs a step happens on, as the tab bar's paths. */
export type TutorialPlace = 'map' | 'kingdom' | 'army';

export const TUTORIAL_PATHS: Record<TutorialPlace, string> = { map: '/', kingdom: '/kingdom', army: '/army' };

export type TutorialStepId = 'barracks' | 'recruit' | 'walls' | 'walk' | 'lair';

export type TutorialStep = {
  id: TutorialStepId;
  place: TutorialPlace;
  /** What to do, in a few words. */
  title: string;
  /** How, in a line. */
  hint: string;
  /** Said for a moment once it's done. */
  done: string;
  icon: 'hammer' | 'swords' | 'shield' | 'steps' | 'lair';
};

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: 'barracks',
    place: 'kingdom',
    title: 'Build a Barracks',
    hint: 'Tap the Barracks plot in your town, then Build. It trains your soldiers.',
    done: 'Barracks built!',
    icon: 'hammer',
  },
  {
    id: 'recruit',
    place: 'army',
    title: 'Recruit Pikemen',
    hint: 'Open the Pikeman card and recruit. Soldiers at home defend your land.',
    done: 'Pikemen recruited!',
    icon: 'swords',
  },
  {
    id: 'walls',
    place: 'kingdom',
    title: 'Build the Walls',
    hint: 'The Mist surges every Sunday night. Walls add to your defense.',
    done: 'Walls built!',
    icon: 'shield',
  },
  {
    id: 'walk',
    place: 'map',
    title: 'Claim your first land',
    hint: 'Tap the shoe and go for a walk. Head for a glowing ? in the Mist: a mine waits there.',
    done: 'Your first land!',
    icon: 'steps',
  },
  {
    id: 'lair',
    place: 'map',
    title: 'Raid a lair',
    hint: 'Lairs lurk in the Mist around your land. Tap one and send your army.',
    done: 'Your army marches!',
    icon: 'lair',
  },
];

/** The walk step's line while the shoe is on: nothing to tap, just keep going. */
export const WALKING_HINT = 'Keep walking: your land appears on the map once your walk is sent.';

/** The lair step's line when no lair shows yet (they're placed around home, once a day). */
export const NO_LAIR_HINT = 'Lairs appear in the Mist around your land. Check back soon.';

/**
 * What a screen saw, any part of it: the Kingdom and Army tabs know the buildings and the army,
 * the map knows the land and the marches. Missing means not seen, not false.
 */
export type Seen = {
  buildings?: Partial<Record<string, number>>;
  /** Units at home plus units away, of any kind. */
  soldiers?: number;
  hasLand?: boolean;
  /** A raid on a lair was ever sent (the latest march is one, or a lair was beaten). */
  raided?: boolean;
};

/** The steps this sighting shows done. */
export function stepsSeenDone(seen: Seen): TutorialStepId[] {
  const done: TutorialStepId[] = [];
  if ((seen.buildings?.barracks ?? 0) > 0) done.push('barracks');
  if ((seen.soldiers ?? 0) > 0) done.push('recruit');
  if ((seen.buildings?.walls ?? 0) > 0) done.push('walls');
  if (seen.hasLand) done.push('walk');
  if (seen.raided) done.push('lair');
  return done;
}

/** The step to show: the first not done, in order; null once all are. */
export function currentStep(done: readonly TutorialStepId[]): TutorialStep | null {
  return TUTORIAL_STEPS.find((s) => !done.includes(s.id)) ?? null;
}

export type TutorialProgress = {
  /** The player saw the welcome pages and the steps are running. */
  on: boolean;
  done: TutorialStepId[];
  /** All done, and the closing card was seen (or the player skipped). */
  finished: boolean;
};

export const NO_TUTORIAL: TutorialProgress = { on: false, done: [], finished: false };

/** Progress read back from the phone's store; anything unreadable is no tutorial. */
export function parseProgress(raw: string | null): TutorialProgress {
  if (!raw) return NO_TUTORIAL;
  try {
    const p = JSON.parse(raw) as Partial<TutorialProgress>;
    const ids = new Set(TUTORIAL_STEPS.map((s) => s.id));
    return {
      on: p.on === true,
      done: Array.isArray(p.done) ? p.done.filter((d): d is TutorialStepId => ids.has(d as TutorialStepId)) : [],
      finished: p.finished === true,
    };
  } catch {
    return NO_TUTORIAL;
  }
}

/** Adds what was seen done; the same object when nothing changes, so nothing re-renders. */
export function withSeen(progress: TutorialProgress, seen: Seen): TutorialProgress {
  if (!progress.on || progress.finished) return progress;
  const fresh = stepsSeenDone(seen).filter((id) => !progress.done.includes(id));
  if (fresh.length === 0) return progress;
  // Kept in step order, so the list reads the way the steps do.
  const done = TUTORIAL_STEPS.map((s) => s.id).filter((id) => progress.done.includes(id) || fresh.includes(id));
  return { ...progress, done };
}
