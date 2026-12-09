import { useNavigation } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { AppState } from 'react-native';

import type { DeedState } from '@/lib/deeds';
import { claimDeed, type ClaimDeedResult, fetchDeeds } from '@/lib/deedsApi';
import type { DeedId, DeedTierId } from '@/lib/rules.generated';
import { supabaseConfigError } from '@/lib/supabase';

function message(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error && 'message' in error) return String((error as { message: unknown }).message);
  return String(error);
}

/**
 * The player's deeds, loaded on mount, when the screen comes back into view (a claim on the
 * Deeds screen shows on the Ruler screen) and when the app comes back. `claim` claims a tier and
 * applies the deeds it returns; it resolves with the result, or null on error.
 */
export function useDeeds() {
  const [deeds, setDeeds] = useState<DeedState[] | null>(null);
  const [error, setError] = useState<string | null>(supabaseConfigError);
  /** The deed whose claim is under way. */
  const [claiming, setClaiming] = useState<DeedId | null>(null);
  const navigation = useNavigation();

  function load() {
    if (supabaseConfigError) return;
    fetchDeeds().then(
      (d) => {
        setDeeds(d);
        setError(null);
      },
      (e) => setError(message(e)),
    );
  }

  async function claim(deed: DeedId, tier: DeedTierId): Promise<ClaimDeedResult | null> {
    setClaiming(deed);
    try {
      const r = await claimDeed(deed, tier);
      if (r.ok) setDeeds(r.deeds);
      else load();
      setError(null);
      return r;
    } catch (e) {
      setError(message(e));
      return null;
    } finally {
      setClaiming(null);
    }
  }

  const onEvent = useEffectEvent(() => {
    load();
  });

  useEffect(() => {
    onEvent();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && onEvent());
    const unfocus = navigation.addListener('focus', () => onEvent());
    return () => {
      sub.remove();
      unfocus();
    };
  }, [navigation]);

  return { deeds, error, claiming, claim, reload: load };
}
