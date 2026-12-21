import { useNavigation } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { AppState } from 'react-native';

import { getKv, onQueueEvent, setKv } from '@/lib/db';
import { fetchNews, type NewsItem, type NewsKind, newsKey, pickNews } from '@/lib/newsApi';
import { supabaseConfigError } from '@/lib/supabase';

const SEEN_KEY = 'news_seen';

/**
 * Mines captured, chests opened, scouts back and deed tiers ready to claim since they were last
 * shown, one at a time:
 * loaded when the screen gains focus, when the app comes back, after every upload (a walk
 * captures and opens), when the next scout is due back, and on `reload` (one was just sent). `kinds` limits it to those kinds
 * (the Kingdom tab shows only scouts). `dismiss` drops the first.
 */
export function useNews(enabled: boolean, kinds?: readonly NewsKind[]) {
  const [queue, setQueue] = useState<NewsItem[]>([]);
  /** When the next scout away is due back: look again then. */
  const [nextScout, setNextScout] = useState<string | null>(null);
  const navigation = useNavigation();

  function load() {
    if (!enabled || supabaseConfigError) return;
    fetchNews()
      .then((news) => {
        const raw = getKv(SEEN_KEY);
        const { show, seen } = pickNews(news, raw ? (JSON.parse(raw) as string[]) : null, kinds);
        setKv(SEEN_KEY, JSON.stringify(seen));
        setNextScout(news.nextScoutBackAt ?? null);
        if (show.length) setQueue((q) => [...q, ...show.filter((i) => !q.some((x) => newsKey(x) === newsKey(i)))]);
      })
      // News is a nicety: the next load tries again.
      .catch(() => {});
  }

  const onEvent = useEffectEvent(() => {
    load();
  });

  // A scout comes back in real time: look a moment after they're due, while this screen is shown.
  useEffect(() => {
    if (!nextScout) return;
    const wait = Math.max(0, Date.parse(nextScout) - Date.now()) + 3000;
    // Timers this long are fine; the app coming back reloads anyway.
    const t = setTimeout(() => {
      if (navigation.isFocused()) onEvent();
    }, Math.min(wait, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [nextScout, navigation]);

  useEffect(() => {
    onEvent();
    const unfocus = navigation.addListener('focus', () => onEvent());
    const sub = AppState.addEventListener('change', (s) => s === 'active' && onEvent());
    const unsubscribe = onQueueEvent((e) => e === 'upload' && onEvent());
    return () => {
      unfocus();
      sub.remove();
      unsubscribe();
    };
  }, [navigation, enabled]);

  return { item: queue[0] ?? null, dismiss: () => setQueue((q) => q.slice(1)), reload: load };
}
