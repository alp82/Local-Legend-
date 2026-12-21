import { useEffect, useState } from 'react';

import { fetchHome, type Home, moveCastle, type MoveCastleResult } from '@/lib/home';
import { supabaseConfigError } from '@/lib/supabase';

/**
 * The player's home for the map: their castle. Loads once, and again when `hasLand` turns true,
 * since a new player has no home until their first walk claims land. After that it moves only when
 * the player moves it here; `moves` counts those, for whatever is measured from the castle.
 */
export function useHome(hasLand: boolean): {
  home: Home | null;
  moves: number;
  move: (lat: number, lng: number) => Promise<MoveCastleResult>;
} {
  const [home, setHome] = useState<Home | null>(null);
  const [moves, setMoves] = useState(0);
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
  async function move(lat: number, lng: number) {
    const r = await moveCastle(lat, lng);
    if (r.ok) {
      setHome({ lat: r.lat, lng: r.lng });
      setMoves((n) => n + 1);
    }
    return r;
  }
  return { home, moves, move };
}
