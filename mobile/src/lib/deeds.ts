// Deeds as the app shows them: long goals in bronze, silver and gold tiers. The catalogue
// (targets, rewards) comes from the rules; progress and claims from the server (lib/deedsApi.ts,
// supabase/migrations/*_deeds.sql). docs/deeds.md describes them.

import { type Deed, type DeedId, type DeedMeasure, type DeedTier, type DeedTierId, type ResourceId, rules } from './rules.generated';

/** One deed as the server reports it. */
export type DeedState = {
  id: DeedId;
  /** Where the deed's measure stands. */
  progress: number;
  /** The tiers claimed, bronze first. */
  claimed: DeedTierId[];
  /** The tiers reached and not claimed yet, bronze first. */
  ready: DeedTierId[];
};

export type DeedView = {
  deed: Deed;
  progress: number;
  /** The best tier claimed, or null before the first claim. */
  medal: DeedTierId | null;
  /** The tier the Claim button claims (the lowest ready), or null. */
  claimable: DeedTier | null;
  /** The next tier to reach, or null once every tier is reached. */
  next: DeedTier | null;
  /** Progress toward `next`, from 0 to 1; 1 once every tier is reached. */
  fraction: number;
  /** Every tier claimed. */
  complete: boolean;
  /** Each tier: claimed, ready to claim, or still ahead. */
  tiers: { tier: DeedTier; status: 'claimed' | 'ready' | 'ahead' }[];
};

export const TIER_NAMES: Record<DeedTierId, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };

const CATEGORY_NAMES: Record<Deed['category'], string> = {
  walking: 'Walking',
  streaks: 'Streaks',
  detours: 'Detours',
  lairs: 'Lairs',
  kingdom: 'Kingdom',
  army: 'Army',
  mines: 'Mines',
  surges: 'Surges',
};

/** What a deed asks for: the workbook's line, with curly apostrophes like the app's own texts. */
export function deedAbout(deed: { description: string }): string {
  return deed.description.replace(/'/g, '’');
}

export function categoryName(deed: Deed): string {
  return CATEGORY_NAMES[deed.category];
}

/** The unit after a measure's numbers: "27.9 / 150 km". */
const UNITS: Record<DeedMeasure, [one: string, many: string]> = {
  kmWalked: ['km', 'km'],
  newGroundKm: ['km', 'km'],
  daysInARow: ['day', 'days'],
  chestsOpened: ['chest', 'chests'],
  rareChests: ['chest', 'chests'],
  lairsCleared: ['lair', 'lairs'],
  strongholdsCleared: ['stronghold', 'strongholds'],
  buildingLevels: ['level', 'levels'],
  keepLevel: ['', ''],
  unitsRecruited: ['unit', 'units'],
  minesCaptured: ['mine', 'mines'],
  surgesHeld: ['surge', 'surges'],
};

const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

/** A measure's value as shown: km to one decimal, rounded down so a target never shows reached early. */
export function measureValue(measure: DeedMeasure, value: number): string {
  const km = measure === 'kmWalked' || measure === 'newGroundKm';
  return fmt.format(km ? Math.floor(value * 10) / 10 : Math.floor(value));
}

/** "27.9 / 150 km", "3 / 7 days", "Keep Lv 3 / 6". */
export function progressText(measure: DeedMeasure, value: number, target: number): string {
  const numbers = `${measureValue(measure, value)} / ${measureValue(measure, target)}`;
  if (measure === 'keepLevel') return `Keep Lv ${numbers}`;
  const [one, many] = UNITS[measure];
  return `${numbers} ${target === 1 ? one : many}`;
}

/** A measure on its own, once every tier is reached: "812.4 km", "31 days", "Keep Lv 10". */
export function totalText(measure: DeedMeasure, value: number): string {
  if (measure === 'keepLevel') return `Keep Lv ${measureValue(measure, value)}`;
  const [one, many] = UNITS[measure];
  return `${measureValue(measure, value)} ${Math.floor(value) === 1 ? one : many}`;
}

const RESOURCE_NAMES: Record<ResourceId, string> = { gold: 'gold', wood: 'wood', stone: 'stone', crystal: 'crystal', gems: 'gems' };
const RESOURCE_ORDER: ResourceId[] = ['gold', 'wood', 'stone', 'crystal', 'gems'];

/** What a tier pays, in words: "+150 XP · 3 crystal". */
export function rewardText(tier: Pick<DeedTier, 'xp' | 'reward'>): string {
  const parts = tier.xp > 0 ? [`+${fmt.format(tier.xp)} XP`] : [];
  for (const r of RESOURCE_ORDER) if ((tier.reward[r] ?? 0) > 0) parts.push(`${fmt.format(tier.reward[r])} ${RESOURCE_NAMES[r]}`);
  return parts.join(' · ');
}

/** How a deed stands, from the rules and the server's state (none yet: nothing done). */
export function deedView(deed: Deed, state?: DeedState): DeedView {
  const progress = state?.progress ?? 0;
  const claimed = new Set(state?.claimed ?? []);
  // The server decides what's ready; the rules only fill in for a deed it didn't list.
  const ready = new Set(state ? state.ready : deed.tiers.filter((t) => progress >= t.target).map((t) => t.tier));
  const tiers = deed.tiers.map((tier) => ({
    tier,
    status: claimed.has(tier.tier) ? ('claimed' as const) : ready.has(tier.tier) ? ('ready' as const) : ('ahead' as const),
  }));
  const next = deed.tiers.find((t) => progress < t.target) ?? null;
  const best = [...tiers].reverse().find((t) => t.status === 'claimed');
  return {
    deed,
    progress,
    medal: best?.tier.tier ?? null,
    claimable: tiers.find((t) => t.status === 'ready')?.tier ?? null,
    next,
    fraction: next ? Math.max(0, Math.min(1, progress / next.target)) : 1,
    complete: tiers.every((t) => t.status === 'claimed'),
    tiers,
  };
}

/** Every deed in the rules' order. */
export function deedViews(states: readonly DeedState[]): DeedView[] {
  const byId = new Map(states.map((s) => [s.id, s]));
  return rules.deeds.list.map((d) => deedView(d, byId.get(d.id)));
}

/** Tiers ready to claim, and tiers claimed, of every deed. */
export function deedCounts(states: readonly DeedState[]): { ready: number; claimed: number; total: number } {
  return {
    ready: states.reduce((n, s) => n + s.ready.length, 0),
    claimed: states.reduce((n, s) => n + s.claimed.length, 0),
    total: rules.deeds.list.reduce((n, d) => n + d.tiers.length, 0),
  };
}

/** The deed and its tier, for an announcement: "Steadfast (Bronze)". */
export function deedTierName(id: DeedId, tier: DeedTierId): string {
  const deed = rules.deeds.list.find((d) => d.id === id);
  return `${deed?.name ?? 'A legend'} (${TIER_NAMES[tier]})`;
}

/**
 * A sparkle's brightness over the 2 s twinkle loop: brightest at `phase` (0 to 1), dimmest half a
 * loop later, in straight lines between, as interpolate() stops.
 */
export function twinkleAt(phase: number): { input: number[]; out: number[] } {
  const p = phase - Math.floor(phase);
  const bright = (t: number) => {
    const d = Math.abs(t - p);
    return 1 - 2 * Math.min(d, 1 - d);
  };
  const input = [...new Set([0, p, (p + 0.5) % 1, 1])].sort((a, b) => a - b);
  return { input, out: input.map((t) => 0.15 + 0.85 * bright(t)) };
}
