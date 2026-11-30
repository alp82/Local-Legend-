import { useEffect, useState } from 'react';

import { fetchHome, type Home } from '@/lib/home';
import { supabaseConfigError } from '@/lib/supabase';

/**
 * The player's home for the map. Loads once, and again when `hasLand` turns true, since a
 * new player has no home until their first walk claims land. Home never moves after that.
 */
export function useHome(hasLand: boolean): Home | null {
  const [home, setHome] = useState<Home | null>(null);
  useEffect(() => {
    if (supabaseConfigError || home) return;
    let alive = true;
    fetchHome()
      .then((h) => alive && h && setHome(h))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [hasLand, home]);
  return home;
}
