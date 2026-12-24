import { useSyncExternalStore } from 'react';

import { getKv, setKv } from '@/lib/db';
import type { KingdomState } from '@/lib/kingdomApi';
import type { UnitId } from '@/lib/rules.generated';
import { openTier, troopId, type TroopId } from '@/lib/troops';

const KEY = 'tier2_shown';
const UNITS: UnitId[] = ['pikeman', 'archer', 'knight', 'battlemage', 'angel'];

// The tiers whose card the player has seen, shared by every screen that shows the card
// (the Kingdom and Army tabs each hold their own kingdom state) and kept across launches. Tier II is
// there under the unit's own id, as it was when there was no other tier; Tier III as 'pikeman-3'.
let shown: TroopId[] | null = null;
const listeners = new Set<() => void>();

function read(): TroopId[] {
  if (shown === null) {
    try {
      shown = JSON.parse(getKv(KEY) ?? '[]') as TroopId[];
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

const cardOf = (unit: UnitId, tier: 2 | 3): TroopId => (tier === 2 ? unit : troopId(unit, tier));

/**
 * The first unit at a tier that hasn't had its card yet, or null. Only the tier it's at now: one the
 * player went straight past isn't news. The server has already promoted its units
 * (supabase/migrations/*_unit_tier_three.sql); the card says so, once. `dismiss` marks it shown.
 */
export function useTierUps(state: KingdomState | null): { unit: UnitId | null; tier: 2 | 3; dismiss: () => void } {
  const seen = useSyncExternalStore(subscribe, read);
  let up: { unit: UnitId; tier: 2 | 3 } | null = null;
  for (const unit of state ? UNITS : []) {
    const tier = openTier(unit, state!.kingdom.buildings, state!.rulerLevel);
    if (tier === 1 || seen.includes(cardOf(unit, tier))) continue;
    up = { unit, tier };
    break;
  }
  return {
    unit: up?.unit ?? null,
    tier: up?.tier ?? 2,
    dismiss: () => {
      if (!up) return;
      shown = [...read(), cardOf(up.unit, up.tier)];
      setKv(KEY, JSON.stringify(shown));
      for (const l of listeners) l();
    },
  };
}
