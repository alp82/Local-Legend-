import { useNavigation } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { AppState } from 'react-native';

import type { Units } from '@/lib/army';
import { type Army, fetchArmy, sendArmy, type SendResult } from '@/lib/armyApi';
import { supabaseConfigError } from '@/lib/supabase';

function message(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error && 'message' in error) return String((error as { message: unknown }).message);
  return String(error);
}

/** How often the marching army moves along its route on the map. */
const TICK_MS = 5_000;

/**
 * The player's Mist camps and their march, for the map. Loaded when the screen comes into view
 * and when the app comes back to the foreground. While an army is out, `now` ticks so the
 * army moves along its route, and the army is loaded again when the current leg ends (the
 * server fights the battle, or brings the survivors home, on that call).
 */
export function useArmy(enabled: boolean) {
  const [army, setArmy] = useState<Army | null>(null);
  const [error, setError] = useState<string | null>(supabaseConfigError);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  function load() {
    if (supabaseConfigError || !enabled) return;
    fetchArmy().then(
      (a) => {
        setArmy(a);
        setError(null);
      },
      (e) => setError(message(e)),
    );
  }

  /** Sends `units` against `camp`. Resolves with the result, or null on error. */
  async function send(camp: number, units: Units): Promise<SendResult | null> {
    setBusy(true);
    try {
      const r = await sendArmy(camp, units);
      setArmy(r.army);
      setError(null);
      return r;
    } catch (e) {
      setError(message(e));
      return null;
    } finally {
      setBusy(false);
    }
  }

  const onEvent = useEffectEvent(() => {
    load();
  });

  const navigation = useNavigation();
  useEffect(() => {
    onEvent();
    const focus = navigation.addListener('focus', onEvent);
    const app = AppState.addEventListener('change', (s) => s === 'active' && onEvent());
    return () => {
      focus();
      app.remove();
    };
  }, [navigation, enabled]);

  // While an army is out: tick for its position, and reload when its leg ends.
  const out = army?.march && army.march.status !== 'home' ? army.march : null;
  useEffect(() => {
    if (!out) return;
    const tick = setInterval(() => setNow(Date.now()), TICK_MS);
    // The server's leg, not the clock's: a march it hasn't fought yet is reloaded at arrival.
    const until = out.status === 'marching' ? out.arriveAt : out.returnAt;
    const reload = setTimeout(onEvent, Math.max(1_000, Date.parse(until) - Date.now() + 1_500));
    return () => {
      clearInterval(tick);
      clearTimeout(reload);
    };
  }, [out]);

  return { army, error, busy, now, send, reload: load };
}
