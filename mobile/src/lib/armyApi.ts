// Contract between the app and the army backend: Mist camps around home and the
// marches that raid them. The server places every camp, owns every march
// timer and fights every battle; the app previews a march from the rules the
// server sends and shows what the server returns.
// Server side: supabase/migrations/*_mist_camps.sql (get_army, send_army, and
// the army in get_kingdom). docs/camps.md has the rules.

import { randomUUID } from 'expo-crypto';

import type { Economy } from './economyApi';
import { client, type Kingdom, withRetries } from './kingdomApi';
import { ensureSession } from './playerState';
import type { Resources, UnitId } from './rules.generated';

export type CampKind = 'raiders' | 'warband' | 'stronghold';

export type Loot = Resources & { xp: number };

export type Camp = {
  id: number;
  tier: 1 | 2 | 3;
  kind: CampKind;
  /** The landmark's or park's name, or null. */
  name: string | null;
  spotKind: string | null;
  spotSubtype: string | null;
  lat: number;
  lng: number;
  /** Straight-line distance from home, in meters: the march's length each way. */
  distanceM: number;
  defense: number;
  loot: Loot;
  defeated: boolean;
  /** An army is marching on it or back from it. */
  targeted: boolean;
};

export type BattleResult = {
  won: boolean;
  /** With the lead bonus when the player led the charge. */
  attack: number;
  defense: number;
  led: boolean;
  lossShare: number;
  lost: Partial<Record<UnitId, number>>;
  loot: Loot | null;
};

export type March = {
  id: number;
  campId: number;
  units: Partial<Record<UnitId, number>>;
  attack: number;
  departedAt: string;
  arriveAt: string;
  returnAt: string;
  status: 'marching' | 'returning' | 'home';
  result: BattleResult | null;
};

/** What the app needs to preview a march, from the server's settings. */
export type ArmyRules = {
  unitSpeedKmh: Partial<Record<UnitId, number>>;
  winLossScale: number;
  winLossMin: number;
  winLossMax: number;
  defeatLoss: number;
  neverLost: UnitId[];
  leadRadiusM: number;
  leadBonus: number;
};

export type Army = {
  camps: Camp[];
  /** The latest march, home or not, or null before the first. */
  march: March | null;
  /** Units on the march right now. */
  away: Partial<Record<UnitId, number>>;
  rules: ArmyRules;
  /** The garrison at home (get_army and send_army only). */
  garrison?: Partial<Record<UnitId, number>>;
};

export type SendFailure =
  | { reason: 'no_camp' | 'camp_defeated' | 'army_away' | 'no_units' }
  | { reason: 'not_enough_units'; unit: UnitId; available: number };

export type SendResult = { army: Army; economy: Economy; kingdom: Kingdom } & (
  | { ok: true; duplicate: boolean; march: March }
  | ({ ok: false } & SendFailure)
);

/** This week's camps, the latest march and the garrison, after settling marches. */
export async function fetchArmy(): Promise<Army> {
  await ensureSession();
  const { data, error } = await client().rpc('get_army');
  if (error) throw error;
  return data as Army;
}

/** Sends `units` against `camp`, with one request id across retries like `buildBuilding`. */
export async function sendArmy(camp: number, units: Partial<Record<UnitId, number>>): Promise<SendResult> {
  const requestId = randomUUID();
  return withRetries(async () => {
    const { data, error } = await client().rpc('send_army', { p_camp: camp, p_units: units, p_request_id: requestId });
    if (error) throw error;
    return data as SendResult;
  });
}
