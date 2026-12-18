import { useNavigation } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { AppState } from 'react-native';

import { fetchMineLevels, type MineLevels } from '@/lib/minesApi';
import { supabaseConfigError } from '@/lib/supabase';

const NONE: MineLevels = {};

/**
 * The player's upgraded mines, by site, so the map shows each at its level. Loaded when the screen
 * gains focus and when the app comes back; `raise` shows an upgrade at once.
 */
export function useMineLevels() {
  const [levels, setLevels] = useState<MineLevels>(NONE);

  const onEvent = useEffectEvent(() => {
    if (supabaseConfigError) return;
    // Only for looks: the next load tries again.
    fetchMineLevels().then(setLevels, () => {});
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

  return { levels, raise: (siteId: string, level: number) => setLevels((l) => ({ ...l, [siteId]: level })) };
}
