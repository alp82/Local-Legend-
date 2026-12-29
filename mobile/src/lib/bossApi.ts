// Contract between the app and the weekend bosses (docs/bosses.md): this weekend's boss, where it
// stands around the player, the one fight, and the artifacts it leaves.
// Server side: supabase/migrations/*_weekend_bosses.sql, *_one_boss_place.sql and *_harder_bosses.sql
// (get_bosses, fight_boss, merge_artifact), and the sites Edge Function ({ bosses: true }), which loads the map around the castle first.

import type { MonsterId } from './army';
import type { Economy } from './economyApi';
import { client, withRetries } from './kingdomApi';
import { ensureSession } from './playerState';
import type { Resources, UnitId } from './rules.generated';
import type { Troops } from './troops';

export type BossId = MonsterId;
export type ArtifactId = 'rhinoHorn' | 'goblinKeys' | 'stormAmulet' | 'stoneCrown';
/** How well a strike landed. */
export type Grade = 'miss' | 'graze' | 'good' | 'perfect';
/** The fight this app shows (private.boss_fight_rules): the server keeps older ones for older apps. */
const FIGHT = 2;

export type BossSpot = {
  id: number;
  /** What the place is: a landmark's subtype, park, square, path, street, or land (the player's own street). */
  kind: string;
  name: string | null;
  lng: number;
  lat: number;
  /** Straight from the castle, in meters. */
  distanceM: number;
};

export type Artifact = {
  id: ArtifactId;
  /** The boss that drops it. */
  boss: BossId;
  /** Loose pieces, and how many times three were merged (its stars). */
  pieces: number;
  stars: number;
  /** What it adds now, a piece adds, and the merged one adds at 1, 2 and 3 stars: 0.2 is 20%. */
  share: number;
  each: number;
  great: number[];
};

export type BossReward = Resources & { xp: number };

export type BossResult = {
  boss: BossId;
  spot: number;
  won: boolean;
  /** Won with perfect strikes only: half again as much loot. */
  flawless: boolean;
  attack: number;
  health: number;
  damage: number;
  strikes: Grade[];
  artifact: ArtifactId;
  pieces: number;
  reward: BossReward;
  /** Units at home that the strikes cost; missing on fights from before they did. */
  lost?: Troops;
};

export type BossRules = {
  /** Strikes in a fight; each does its share of the Attack times its grade, up to maxShare of the boss's health. */
  strikes: number;
  grades: Record<Grade, number>;
  maxShare: number;
  /** How many in a thousand of the units at home a strike costs. */
  losses: Record<Grade, number>;
  radiusM: number;
  accuracyM: number;
  /** How much harder the unit it's weak to hits: 0.5 is half again. */
  weakBonus: number;
  mergePieces: number;
  maxStars: number;
};

export type Bosses = {
  boss: BossId;
  /** The weekend's Saturday (YYYY-MM-DD). */
  weekend: string;
  opensAt: string;
  closesAt: string;
  health: number;
  attack: number;
  /** Units at home that a fight can cost. */
  atRisk: number;
  weakTo: UnitId;
  /** What a win pays, besides a piece of the artifact. */
  reward: BossReward;
  /** False while the map around the castle is still loading: ask again for its place. */
  ready: boolean;
  /** No castle yet, and no place given to look around. */
  needsPlace: boolean;
  /** Where it stands, once that's picked. */
  spot: BossSpot | null;
  /** This weekend's fight, once it's been fought. */
  fight: BossResult | null;
  /** The boss of the weekend after, and the unit it's weak to. The app keeps them to itself until Thursday. */
  next: BossId;
  nextWeakTo: UnitId;
  /** Bosses beaten, ever. */
  beaten: number;
  artifacts: Artifact[];
  rules: BossRules;
};

export type FightFailure = 'closed' | 'fought' | 'gone' | 'too_far';
export type FightResult = { economy: Economy; bosses: Bosses } & (
  | { ok: true; duplicate: boolean; result: BossResult }
  | { ok: false; reason: FightFailure; distanceM?: number }
);

type LngLat = [lng: number, lat: number];

/** The weekend's boss. `at` is where to look for its place without a castle. */
export async function fetchBosses(at?: LngLat | null): Promise<Bosses> {
  await ensureSession();
  const { data, error } = await client().rpc('get_bosses', { p_lng: at?.[0], p_lat: at?.[1], p_fight: FIGHT });
  if (error) throw error;
  return data as unknown as Bosses;
}

/** The same, loading a few more areas of the map around the castle first; again while `ready` is false. */
export async function findBossPlace(at?: LngLat | null): Promise<Bosses> {
  await ensureSession();
  const { data, error } = await client().functions.invoke<Bosses>('sites', { body: { bosses: true, at: at ?? undefined, fight: FIGHT } });
  if (error) {
    const body = await error.context?.json?.().catch(() => null);
    throw new Error(body?.message ?? error.message);
  }
  return data as Bosses;
}

/**
 * The weekend's one fight, with the strikes the player made. `requestId` is made once per fight, so
 * a fight whose answer was lost can be sent again and still counts once.
 */
export async function fightBoss(spot: number, at: LngLat, accuracyM: number, strikes: Grade[], requestId: string): Promise<FightResult> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('fight_boss', {
      p_spot: spot,
      p_lng: at[0],
      p_lat: at[1],
      p_accuracy: accuracyM,
      p_strikes: strikes,
      p_request_id: requestId,
      p_fight: FIGHT,
    });
    if (error) throw error;
    return data as unknown as FightResult;
  });
}

/** Merges three pieces: the artifact gets `stars` stars. Asking again for the same stars is harmless. */
export async function mergeArtifact(artifact: ArtifactId, stars: number): Promise<{ ok: boolean; artifacts: Artifact[] }> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('merge_artifact', { p_artifact: artifact, p_stars: stars });
    if (error) throw error;
    return data as unknown as { ok: boolean; artifacts: Artifact[] };
  });
}
