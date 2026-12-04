import { useNavigation } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { AppState } from 'react-native';

import { getKv, onQueueEvent, setKv } from '@/lib/db';
import { fetchNews, type NewsItem, newsKey, pickNews } from '@/lib/newsApi';
import { supabaseConfigError } from '@/lib/supabase';

const SEEN_KEY = 'news_seen';

/**
 * Mines captured and chests opened since they were last shown, one at a time: loaded when the
 * screen gains focus, when the app comes back, and after every upload (a walk captures and
 * opens). `dismiss` drops the first.
 */
export function useNews(enabled: boolean) {
  const [queue, setQueue] = useState<NewsItem[]>([]);

  function load() {
    if (!enabled || supabaseConfigError) return;
    fetchNews()
      .then((news) => {
        const raw = getKv(SEEN_KEY);
        const { show, seen } = pickNews(news, raw ? (JSON.parse(raw) as string[]) : null);
        setKv(SEEN_KEY, JSON.stringify(seen));
        if (show.length) setQueue((q) => [...q, ...show.filter((i) => !q.some((x) => newsKey(x) === newsKey(i)))]);
      })
      // News is a nicety: the next load tries again.
      .catch(() => {});
  }

  const onEvent = useEffectEvent(() => {
    load();
  });
  const navigation = useNavigation();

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

  return { item: queue[0] ?? null, dismiss: () => setQueue((q) => q.slice(1)) };
}
