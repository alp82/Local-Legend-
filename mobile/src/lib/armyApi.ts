// Contract between the app and the army backend: Mist camps around home, the
// marches that raid them, and marches that reclaim lost or fenced-in land. The
// server places every camp, owns every march timer and fights every battle;
// the app previews a march from the rules the server sends and shows what the
// server returns.
// Server side: supabase/migrations/*_mist_camps.sql (get_army, send_army, and
// the army in get_kingdom) and *_army_reclaim.sql (preview_reclaim,
// send_reclaim), *_daily_lairs.sql (a lair every day, each hiding a scenario).
// docs/camps.md has the rules.

import { randomUUID } from 'expo-crypto';

import type { Economy } from './economyApi';
import { client, type Kingdom, withRetries } from './kingdomApi';
import { ensureSession } from './playerState';
import type { Resources, UnitId } from './rules.generated';
import type { TroopId, Troops } from './troops';

export type CampKind = 'raiders' | 'warband' | 'stronghold';

export type Loot = Resources & { xp: number };

/** What a lair can hide (docs/camps.md): the server picks one, unseen, for each lair. */
export type LairScenario = 'ordinary' | 'hoard' | 'sleeping' | 'empty' | 'warhost' | 'trap';

/** One thing a lair could hide, with the Defense and loot it would have. */
export type LairPossibility = { scenario: LairScenario; defense: number; loot: Loot };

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
  /** The true Defense once fought, else the highest it could be. */
  defense: number;
  /** The true loot once fought, else an ordinary lair's. */
  loot: Loot;
  /**
   * What the lair could hide, as far as the Watchtower can tell: four
   * possibilities without one, the truth alone from level 5. Always includes
   * the truth.
   */
  possible?: LairPossibility[];
  /** What it hid, once an army has fought there; null before. */
  scenario?: LairScenario | null;
  defeated: boolean;
  /** Found by a scout (a warband or stronghold shows only once found, or inside the Watchtower's sight). */
  scouted?: boolean;
  /** An army is marching on it or back from it. */
  targeted: boolean;
  /**
   * Its tier's renown when it was placed: Defense, gold, wood and stone × (1 + renownStep)^renown
   * (docs/camps.md, "Renown"). Missing from a server before renown.
   */
  renown?: number;
};

export type BattleResult = {
  won: boolean;
  /** With the lead bonus when the player led the charge. */
  attack: number;
  /** Null when the lair was a trap. */
  defense: number | null;
  led: boolean;
  lossShare: number;
  lost: Troops;
  loot: Loot | null;
  /** A reclaim: the cells it reclaimed. */
  cells?: number;
  /** A raid: what the lair hid, and whether it was a trap (no fight, no loot). */
  scenario?: LairScenario;
  trap?: boolean;
};

export type March = {
  id: number;
  /** A raid on a camp, or reclaiming land around `target`. */
  kind: 'camp' | 'reclaim';
  campId: number | null;
  target: { lat: number; lng: number } | null;
  /** A reclaim's cells. */
  cells: number;
  units: Troops;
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
  /** The Warlord leads from further away (docs/heroes.md). */
  leadRadiusM: number;
  leadBonus: number;
  /** The hero's extra Attack against camps: 0.1 for the Warlord. */
  attackBonus?: number;
  /** The hero's extra march speed: 0.3 for the Rider. */
  speedBonus?: number;
  reclaimRadiusM: number;
  reclaimAttackPerCell: number;
  reclaimLoss: number;
  /** The share of every unit, Archers too, a trap takes. */
  trapLoss?: number;
  /** How many possibilities a lair shows at each Watchtower level (index 0: none). */
  lairIntel?: number[];
  /** The player's Watchtower level. */
  watchtower?: number;
  /** What each point of renown adds (0.08), and where renown stops. */
  renownStep?: number;
  renownMax?: number;
  /** The player's renown per lair tier now: the next lairs are placed with it. */
  renown?: Partial<Record<'1' | '2' | '3', number>>;
};

export type Army = {
  camps: Camp[];
  /** The latest march, home or not, or null before the first. */
  march: March | null;
  /** Units on the march right now. */
  away: Troops;
  rules: ArmyRules;
  /** The garrison at home (get_army and send_army only). */
  garrison?: Troops;
};

export type SendFailure =
  | { reason: 'no_camp' | 'camp_defeated' | 'army_away' | 'no_units' | 'no_home' | 'nothing_to_reclaim' }
  | { reason: 'not_enough_units'; unit: TroopId; available: number }
  | { reason: 'too_weak'; required: number; attack: number };

/** What reclaiming the land around a spot would take. */
export type ReclaimPreview = {
  lat: number;
  lng: number;
  /** Zoom 21 cell ids (x × 2^21 + y). */
  cells: number[];
  lost: number;
  pocket: number;
  /** Attack needed. */
  required: number;
  /** From home, or null without one. */
  distanceM: number | null;
  radiusM: number;
};

export type SendResult = { army: Army; economy: Economy; kingdom: Kingdom } & (
  | { ok: true; duplicate: boolean; march: March }
  | ({ ok: false } & SendFailure)
);

/** Today's lairs, the latest march and the garrison, after settling marches. */
export async function fetchArmy(): Promise<Army> {
  await ensureSession();
  const { data, error } = await client().rpc('get_army');
  if (error) throw error;
  return data as Army;
}

/** Sends `units` against `camp`, with one request id across retries like `buildBuilding`. */
export async function sendArmy(camp: number, units: Troops): Promise<SendResult> {
  const requestId = randomUUID();
  return withRetries(async () => {
    const { data, error } = await client().rpc('send_army', { p_camp: camp, p_units: units, p_request_id: requestId });
    if (error) throw error;
    return data as SendResult;
  });
}

/** The lost land and fenced-in pockets the army could reclaim around a spot. */
export async function previewReclaim(lat: number, lng: number): Promise<ReclaimPreview> {
  await ensureSession();
  const { data, error } = await client().rpc('preview_reclaim', { p_lat: lat, p_lng: lng });
  if (error) throw error;
  return data as ReclaimPreview;
}

/** Sends `units` to reclaim the land around a spot, with one request id across retries. */
export async function sendReclaim(lat: number, lng: number, units: Troops): Promise<SendResult> {
  const requestId = randomUUID();
  return withRetries(async () => {
    const { data, error } = await client().rpc('send_reclaim', { p_lat: lat, p_lng: lng, p_units: units, p_request_id: requestId });
    if (error) throw error;
    return data as SendResult;
  });
}
