// Contract between the app and the Legend map backend. The tiles themselves come straight
// from the public Storage bucket; these calls only read the switches and queue tiles.
// Server side: supabase/migrations/*_fantasy_tiles.sql (get_legend_map_config,
// request_legend_map_tiles), *_legend_map_start.sql (set_legend_map_start) and
// supabase/legend-map-renderer (painting).
import type { TileZXY } from './legendMapTiles';
import { ensureSession } from './playerState';
import { supabase, supabaseConfigError } from './supabase';

export type LegendMapConfig = { enabled: boolean; version: number; bucket: string };

export type LegendMapRequest = {
  enabled: boolean;
  version: number;
  /** Requested tiles still waiting to be painted. */
  pending: TileZXY[];
  /** Requested tiles painted (their label files exist). */
  ready: TileZXY[];
  /** Tiles this call queued. */
  queued: number;
  /** A limit kept some tiles from being queued; reason says which. */
  capped: boolean;
  reason: 'throttled' | 'player' | 'global' | 'queue' | null;
  /** Requested tiles refused for lying too far from the player's own ground. */
  far: number;
};

/** Where a player with no land starts: their ground until their first walk. */
export type LegendMapStart =
  | ({ ok: true } & LegendMapRequest)
  /** off: the Legend map is switched off; land: the player has land; used: they moved their start too often. */
  | { ok: false; reason: 'off' | 'land' | 'used' };

function client() {
  if (!supabase) throw new Error(supabaseConfigError ?? 'Supabase is not configured.');
  return supabase;
}

/** The server's switches. Signed-out callers are refused, so this waits for the (anonymous) sign-in on a fresh install. */
export async function fetchLegendMapConfig(): Promise<LegendMapConfig> {
  await ensureSession();
  const { data, error } = await client().rpc('get_legend_map_config');
  if (error) throw error;
  return data as LegendMapConfig;
}

/** Queues the tiles never painted (the first `visible` are on screen) and returns what is still pending. */
export async function requestLegendMapTiles(tiles: TileZXY[], visible: number): Promise<LegendMapRequest> {
  await ensureSession();
  const { data, error } = await client().rpc('request_legend_map_tiles', { p_tiles: tiles, p_visible: visible });
  if (error) throw error;
  return data as LegendMapRequest;
}

/**
 * For a player with no land yet: where they stand counts as their own ground until their first
 * walk, so the tiles around it may be painted, and the 3 × 3 tiles around it are queued at once.
 */
export async function setLegendMapStart([lng, lat]: [number, number]): Promise<LegendMapStart> {
  await ensureSession();
  const { data, error } = await client().rpc('set_legend_map_start', { p_lng: lng, p_lat: lat });
  if (error) throw error;
  return data as LegendMapStart;
}
