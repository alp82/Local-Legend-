import { useNavigation } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { AppState } from 'react-native';

import { errorText } from '@/lib/errors';
import { fetchPowers, type Powers } from '@/lib/powersApi';
import { supabaseConfigError } from '@/lib/supabase';

/**
 * The Trading Post's tickets, the Mage Guild's spells, and the beacons, Wards and Scry
 * patches, loaded when the screen gains focus and when the app comes back.
 */
export function usePowers(enabled = true) {
  const [powers, setPowers] = useState<Powers | null>(null);
  const [error, setError] = useState<string | null>(null);

  function load(): Promise<void> {
    if (!enabled || supabaseConfigError) return Promise.resolve();
    return fetchPowers().then(
      (p) => {
        setPowers(p);
        setError(null);
      },
      (e) => setError(errorText(e)),
    );
  }

  const onEvent = useEffectEvent(() => {
    load();
  });

  const navigation = useNavigation();

  useEffect(() => {
    onEvent();
    const unfocus = navigation.addListener('focus', () => onEvent());
    const sub = AppState.addEventListener('change', (s) => s === 'active' && onEvent());
    return () => {
      unfocus();
      sub.remove();
    };
  }, [navigation]);

  return { powers, error, reload: load, set: setPowers };
}
