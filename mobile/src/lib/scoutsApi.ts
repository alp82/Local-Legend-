// Contract between the app and the Watchtower's scouts: hiring a scout, sending
// them in a compass direction, and their reports. The server owns every timer
// and writes every report; the app shows what it returns.
// Server side: supabase/migrations/*_watchtower_scouts.sql (send_scout, and the
// scouts in get_kingdom). docs/scouts.md has the rules.

import { randomUUID } from 'expo-crypto';

import type { CampKind } from './armyApi';
import type { Economy } from './economyApi';
import { client, withRetries } from './kingdomApi';
import type { Resources } from './rules.generated';

export const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export type ScoutReport = {
  /** Lost in the Mist: no report, no find. */
  lost: boolean;
  camps: { id: number; kind: CampKind; tier: number; distanceM: number }[];
  mines: { subtype: string; name: string | null; distanceM: number }[];
  found: { gold: number; crystal: number } | null;
};

export type ScoutMission = {
  id: number;
  direction: Direction;
  rangeM: number;
  departedAt: string;
  returnAt: string;
  back: boolean;
  result: ScoutReport | null;
};

export type Scouts = {
  /** Scouts the Watchtower has: 0 without one. */
  total: number;
  /** Scouts away now. */
  out: number;
  costGold: number;
  rangeM: number;
  tripMinutes: number;
  /** Directions a scout went this week, with when each opens again (ISO). One scout per direction a week. */
  scouted?: Partial<Record<Direction, string>>;
  /** The ones away, soonest back first. */
  missions: ScoutMission[];
  /** The last 5 back, latest first. */
  reports: ScoutMission[];
};

export type ScoutResult = { scouts: Scouts; economy: Economy } & (
  | { ok: true; duplicate: boolean; mission: ScoutMission }
  | { ok: false; reason: 'needs_watchtower' | 'no_home' }
  | { ok: false; reason: 'no_scouts'; nextBackAt: string }
  | { ok: false; reason: 'scouted'; until: string }
  | { ok: false; reason: 'not_enough'; missing: Partial<Resources> }
);

/** Hires a scout and sends them toward `direction`, with one request id across retries. */
export async function sendScout(direction: Direction): Promise<ScoutResult> {
  const requestId = randomUUID();
  return withRetries(async () => {
    const { data, error } = await client().rpc('send_scout', { p_direction: direction, p_request_id: requestId });
    if (error) throw error;
    return data as ScoutResult;
  });
}
