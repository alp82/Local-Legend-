// Contract between the app and mine upgrades: a mine's level for the player, and upgrading
// it one level. The server decides every spend; the app previews from the rules.
// Server side: supabase/migrations/*_all_buildings.sql (get_mine, upgrade_mine).
// docs/economy.md#mines has the rules.

import { randomUUID } from 'expo-crypto';

import type { Economy } from './economyApi';
import { client, withRetries } from './kingdomApi';
import type { MineId, Resources } from './rules.generated';

export type MineInfo = {
  siteId: string;
  mine: MineId;
  /** On the player's land. */
  owned: boolean;
  /** 1 once captured; upgrades raise it. */
  level: number;
  maxLevel: number;
  keepLevel: number;
  construction: { open: boolean; buildsToday: number; buildsPerDay: number; nextBuildAt: string | null };
};

export type UpgradeMineResult = { siteId: string; mine: MineId; economy: Economy; mineState: MineInfo } & (
  | { ok: true; duplicate: boolean; level: number; cost: Resources; xp: number; outputPerDay: number; rulerLevel: number; levelUp: boolean }
  | { ok: false; reason: 'not_owned' | 'already_built' | 'not_next_level' | 'max_level'; level: number }
  | { ok: false; reason: 'ruler_level' | 'keep_level'; level: number; required: number; current: number }
  | { ok: false; reason: 'daily_limit'; level: number; nextBuildAt: string }
  | { ok: false; reason: 'not_enough'; level: number; missing: Partial<Resources> }
);

/** A mine site's level and what upgrading it needs, or null for a site that isn't a mine. */
export async function fetchMine(siteId: string): Promise<MineInfo | null> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('get_mine', { p_site: siteId });
    if (error) throw error;
    return (data as MineInfo | null) ?? null;
  });
}

/** Levels by site id, of the mines upgraded past level 1. */
export type MineLevels = Record<string, number>;

/** The player's upgraded mines (public.player_mines: each player reads only their own). */
export async function fetchMineLevels(): Promise<MineLevels> {
  return withRetries(async () => {
    const { data, error } = await client().from('player_mines').select('site_id, level');
    if (error) throw error;
    return Object.fromEntries(data.map((m) => [m.site_id, m.level]));
  });
}

/** Upgrades a mine to `level`, with one request id across retries, like buildBuilding. */
export async function upgradeMine(siteId: string, level: number): Promise<UpgradeMineResult> {
  const requestId = randomUUID();
  return withRetries(async () => {
    const { data, error } = await client().rpc('upgrade_mine', { p_site: siteId, p_level: level, p_request_id: requestId });
    if (error) throw error;
    return data as UpgradeMineResult;
  });
}
