import { useSyncExternalStore } from 'react';

import { getKv, setKv } from '@/lib/db';
import type { KingdomState } from '@/lib/kingdomApi';
import type { UnitId } from '@/lib/rules.generated';
import { openTier } from '@/lib/troops';

const KEY = 'tier2_shown';
const UNITS: UnitId[] = ['pikeman', 'archer', 'knight', 'battlemage', 'angel'];

// The units whose Tier II card the player has seen, shared by every screen that shows the card
// (the Kingdom and Army tabs each hold their own kingdom state) and kept across launches.
let shown: UnitId[] | null = null;
const listeners = new Set<() => void>();

function read(): UnitId[] {
  if (shown === null) {
    try {
      shown = JSON.parse(getKv(KEY) ?? '[]') as UnitId[];
    } catch {
      shown = [];
    }
  }
  return shown;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * The first unit whose Tier II is open and hasn't had its card yet, or null. The server has
 * already promoted its units (supabase/migrations/*_free_tier_two.sql); the card says so, once.
 * `dismiss` marks it shown.
 */
export function useTierUps(state: KingdomState | null): { unit: UnitId | null; dismiss: () => void } {
  const seen = useSyncExternalStore(subscribe, read);
  const unit = state
    ? (UNITS.find((u) => !seen.includes(u) && openTier(u, state.kingdom.buildings, state.rulerLevel) === 2) ?? null)
    : null;
  return {
    unit,
    dismiss: () => {
      if (!unit) return;
      shown = [...read(), unit];
      setKv(KEY, JSON.stringify(shown));
      for (const l of listeners) l();
    },
  };
}
