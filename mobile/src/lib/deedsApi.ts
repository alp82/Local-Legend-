// Contract between the app and the server for Deeds: every deed's progress and claims, and
// claiming a tier. Server side: supabase/migrations/*_deeds.sql (get_deeds, claim_deed). The
// catalogue (targets, rewards) is in the rules; docs/deeds.md describes it.

import type { DeedState } from './deeds';
import { client, withRetries } from './kingdomApi';
import { ensureSession } from './playerState';
import type { DeedId, DeedTierId, Resources } from './rules.generated';

export type ClaimDeedResult =
  | {
      ok: true;
      /** True when the tier was claimed before: this is what that claim paid. */
      duplicate: boolean;
      deed: DeedId;
      tier: DeedTierId;
      /** What reached the treasury (gold, wood and stone stop at the Treasury's caps). */
      reward: Resources;
      xp: number;
      /** What the Treasury's caps held back, or null. */
      capped: Partial<Resources> | null;
      rulerLevel: number;
      levelUp: boolean;
      /** Every deed after the claim. */
      deeds: DeedState[];
    }
  | { ok: false; reason: 'not_reached'; deed: DeedId; tier: DeedTierId; progress: number; target: number };

export async function fetchDeeds(): Promise<DeedState[]> {
  await ensureSession();
  const { data, error } = await client().rpc('get_deeds');
  if (error) throw error;
  return (data as unknown as { deeds: DeedState[] }).deeds;
}

/** Claims a reached tier. Claiming it twice returns the first claim, so retries are safe. */
export async function claimDeed(deed: DeedId, tier: DeedTierId): Promise<ClaimDeedResult> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('claim_deed', { p_deed: deed, p_tier: tier });
    if (error) throw error;
    return data as unknown as ClaimDeedResult;
  });
}
