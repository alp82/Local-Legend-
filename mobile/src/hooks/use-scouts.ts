import { useEffect, useEffectEvent, useState } from 'react';

import type { Economy } from '@/lib/economyApi';
import { errorText } from '@/lib/errors';
import { fetchKingdom } from '@/lib/kingdomApi';
import { scoutFailure } from '@/lib/scouts';
import { type Direction, type Scouts, sendScout } from '@/lib/scoutsApi';
import { supabaseConfigError } from '@/lib/supabase';

import { rememberBuildingLevels } from './use-building-levels';

/**
 * The Watchtower's scouts for the map, where the castle sends them: loaded each time `on` turns
 * true (the castle's panel opens), since they come with the whole kingdom.
 */
export function useScouts(on: boolean, onEconomy: (economy: Economy) => void) {
  const [scouts, setScouts] = useState<Scouts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function load() {
    if (supabaseConfigError) return;
    fetchKingdom().then(
      (k) => {
        setScouts(k.scouts ?? null);
        setError(null);
        rememberBuildingLevels(k.kingdom.buildings);
      },
      (e) => setError(errorText(e)),
    );
  }

  const onOpen = useEffectEvent(() => {
    load();
  });
  useEffect(() => {
    if (on) onOpen();
  }, [on]);

  /** Sends a scout. Resolves with a line on why not, or null once they're off. */
  async function send(direction: Direction): Promise<string | null> {
    setBusy(true);
    try {
      const r = await sendScout(direction);
      setScouts(r.scouts);
      onEconomy(r.economy);
      return scoutFailure(r);
    } catch (e) {
      return errorText(e);
    } finally {
      setBusy(false);
    }
  }

  return { scouts, error, busy, send, reload: load };
}
