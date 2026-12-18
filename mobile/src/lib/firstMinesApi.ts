// Contract between the app and the first mines backend: the two mines nearest a new player,
// shown as glowing "?" marks in the Mist (docs/map-reveal.md).
// Server side: the sites Edge Function ({ firstMines: [lng, lat] }) and public.first_mines in
// supabase/migrations/*_first_mines.sql.

import { ensureSession } from './playerState';
import { supabase, supabaseConfigError } from './supabase';

export type FirstMine = {
  /** The mine's site id, as on the map (lib/sitesApi.ts). */
  id: string;
  lng: number;
  lat: number;
  /** On the player's land, or captured once (it may have been lost to a surge since). */
  captured: boolean;
};

export type FirstMinesResult = {
  /** False while the map areas around the player are still loading: ask again shortly. */
  ready: boolean;
  /** Nearest first; none for a player who had land before they were picked, or with no mine near. */
  mines: FirstMine[];
};

/**
 * The player's first mines. The first call that finds mines near `at` picks them for good;
 * later calls return the same ones wherever the player is. Throws on error.
 */
export async function fetchFirstMines(at: [lng: number, lat: number]): Promise<FirstMinesResult> {
  await ensureSession();
  if (!supabase) throw new Error(supabaseConfigError ?? 'Supabase is not configured.');
  const { data, error } = await supabase.functions.invoke<FirstMinesResult>('sites', { body: { firstMines: at } });
  if (error) {
    const body = await error.context?.json?.().catch(() => null);
    throw new Error(body?.message ?? error.message);
  }
  return { ready: data?.ready ?? false, mines: data?.mines ?? [] };
}
