// The player's first mines (lib/firstMinesApi.ts): the "?" marks in the Mist. Kept on the phone,
// so the marks show at once on the next start and offline.
//
// - Never picked and the player has no land: asks the server near `at`, again every 1.5 s while
//   the areas around them load (the Edge Function fetches the next ones on each call).
// - Never picked and the player has land: they're past it. Nothing to ask, ever.
// - Picked: asks again when the land changes, to learn which were captured. Once every mine is
//   captured, or none was found, it stops for good.
import { useEffect, useEffectEvent, useMemo, useState } from 'react';

import { getKv, setKv } from '@/lib/db';
import { fetchFirstMines, type FirstMine } from '@/lib/firstMinesApi';

const KEY = 'first_mines';
/** Waits between asks while the areas around the player load, and the most asks per start. */
const LOADING_RETRY_MS = 1500;
const LOADING_TRIES = 12;
/** Waits between asks after an error, and the most per start. */
const ERROR_RETRY_MS = 10_000;
const ERROR_TRIES = 3;

type Stored = { mines: FirstMine[]; done: boolean };

function readStored(): Stored | null {
  try {
    const v = JSON.parse(getKv(KEY) ?? 'null');
    return v && Array.isArray(v.mines) ? (v as Stored) : null;
  } catch {
    return null;
  }
}

function store(next: Stored) {
  try {
    setKv(KEY, JSON.stringify(next));
  } catch {
    // shown from memory this run; asked again next start
  }
}

/** Forgets the first mines on this phone (debug), so the next start asks again. */
export function forgetFirstMines() {
  setKv(KEY, null);
}

export type FirstMinesState = {
  /** The marks to show: picked and not captured. */
  mines: FirstMine[];
  /** Asked, and the answer is in: picked, none near, or past it. */
  settled: boolean;
};

export function useFirstMines({
  enabled,
  at,
  hasLand,
  landKey,
}: {
  enabled: boolean;
  /** Where the player is, [lng, lat], once known. */
  at: [number, number] | null;
  /** Whether the player has land; undefined until their territory has loaded. */
  hasLand: boolean | undefined;
  /** Changes when the player's land changes. */
  landKey: string;
}): FirstMinesState {
  const [stored, setStored] = useState<Stored | null>(readStored);
  const [tries, setTries] = useState({ loading: 0, errors: 0 });
  const [retry, setRetry] = useState(0);

  const save = useEffectEvent((next: Stored) => {
    store(next);
    setStored(next);
  });

  const ask = useEffectEvent(() => {
    // asked with any position once picked: the server keeps the pick
    const where = at ?? (stored?.mines[0] ? ([stored.mines[0].lng, stored.mines[0].lat] as [number, number]) : null);
    if (!where) return () => {};
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const again = (ms: number) => {
      timer = setTimeout(() => setRetry((r) => r + 1), ms);
    };
    fetchFirstMines(where).then(
      (r) => {
        if (cancelled) return;
        if (!r.ready) {
          if (tries.loading < LOADING_TRIES) {
            setTries((t) => ({ ...t, loading: t.loading + 1 }));
            again(LOADING_RETRY_MS);
          }
          return;
        }
        save({ mines: r.mines, done: r.mines.every((m) => m.captured) });
      },
      () => {
        if (cancelled || tries.errors >= ERROR_TRIES) return;
        setTries((t) => ({ ...t, errors: t.errors + 1 }));
        again(ERROR_RETRY_MS);
      },
    );
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  });

  const done = stored?.done ?? false;
  const picked = stored !== null;
  // Never picked: wait for the land to load, then ask (no land) or stop (land). Picked: ask on
  // each change of land.
  const wanted = enabled && !done && (picked || (hasLand === false && at !== null));
  const pastIt = !picked && hasLand === true;
  const located = at !== null;

  useEffect(() => {
    if (!wanted) return;
    return ask();
  }, [wanted, landKey, retry, located]);

  const mines = useMemo(() => (enabled && stored && !stored.done ? stored.mines.filter((m) => !m.captured) : []), [enabled, stored]);
  return { mines, settled: done || picked || pastIt };
}
