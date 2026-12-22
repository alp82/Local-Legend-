import { clearLastNotificationResponse, useLastNotificationResponse } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { AppState } from 'react-native';

import { askMap } from '@/hooks/use-map-ask';
import type { ReminderFacts } from '@/lib/reminderPlan';
import { reminderOpens, shouldAskReminders, syncReminders } from '@/lib/reminders';

/**
 * Keeps the reminders (docs/reminders.md) counting from this visit: planned again when the app comes
 * to the front and when what they say changes. `facts` is null until the first steps are done.
 * Returns whether to ask the player about them, until `asked`.
 */
export function useReminders(facts: ReminderFacts | null): { ask: boolean; asked: () => void } {
  const [ask, setAsk] = useState(false);
  const key = facts && JSON.stringify([facts.canRaid, facts.bosses?.opensAt, facts.bosses?.boss, facts.bosses?.spot?.name]);
  const plan = useEffectEvent(() => {
    if (!facts) return;
    // Only a nicety: without them the game goes on.
    syncReminders(facts).catch(() => {});
    shouldAskReminders().then(setAsk, () => {});
  });
  useEffect(() => {
    if (key === null) return;
    plan();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && plan());
    return () => sub.remove();
  }, [key]);
  return { ask, asked: () => setAsk(false) };
}

/** A tapped reminder opens what it's about on the map, also when the tap started the app. */
export function useReminderTaps() {
  const response = useLastNotificationResponse();
  useEffect(() => {
    const opens = response && reminderOpens(response);
    if (!opens) return;
    clearLastNotificationResponse();
    askMap(opens);
    router.navigate('/');
  }, [response]);
}
