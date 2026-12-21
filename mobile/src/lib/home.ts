// The player's home, shown on the map as their castle. The server decides where home is
// (private.home_cell in supabase/migrations/*_mist_surge.sql): the cell stored in
// public.player_homes, or until one is stored, the first cell the player claimed. That's where
// the first walk started, which for most players is home; the rest move the castle to where they
// want it (public.move_castle in supabase/migrations/*_move_castle.sql). The app asks the same two
// questions, through tables the player may read (their own rows only).

import { CELL_ZOOM, tileXYToLngLat } from './geo';
import { ensureSession } from './playerState';
import { supabase, supabaseConfigError } from './supabase';

export type Home = { lng: number; lat: number };

const CELLS = 2 ** CELL_ZOOM;

/** Center of a zoom-21 cell id (x * 2^21 + y). */
export function cellCenter(cell: number): Home {
  const x = Math.floor(cell / CELLS);
  const y = cell - x * CELLS;
  const [lng, lat] = tileXYToLngLat(x + 0.5, y + 0.5, CELL_ZOOM);
  return { lng, lat };
}

/** The player's home, or null before their first claimed land. */
export async function fetchHome(): Promise<Home | null> {
  if (!supabase) throw new Error(supabaseConfigError ?? 'Supabase is not configured.');
  await ensureSession();
  const stored = await supabase.from('player_homes').select('cell').maybeSingle();
  if (stored.error) throw stored.error;
  let cell = stored.data?.cell ?? null;
  if (cell === null) {
    const first = await supabase
      .from('claimed_cells')
      .select('cell')
      .order('first_claimed_at', { ascending: true })
      .order('cell', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (first.error) throw first.error;
    cell = first.data?.cell ?? null;
  }
  return cell === null ? null : cellCenter(cell);
}

/** Where the castle stands now, or why it stayed: it goes on the player's own land, once a game day. */
export type MoveCastleResult = ({ ok: true } & Home) | { ok: false; reason: 'no_land' | 'not_your_land' | 'once_a_day' };

/** Moves the castle to the player's land nearest a point. */
export async function moveCastle(lat: number, lng: number): Promise<MoveCastleResult> {
  if (!supabase) throw new Error(supabaseConfigError ?? 'Supabase is not configured.');
  await ensureSession();
  const { data, error } = await supabase.rpc('move_castle', { p_lat: lat, p_lng: lng });
  if (error) throw error;
  return data as unknown as MoveCastleResult;
}
