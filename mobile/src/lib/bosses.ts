// Weekend bosses and their artifacts, worked out for the screen (docs/bosses.md): what each one is
// called and how it fights, when it's here, how far it stands, how a strike lands, and what an
// artifact gives. No React and no images, so it can be tested; the art is in components/boss-art.ts.

import { MONSTERS } from './army';
import type { Artifact, ArtifactId, Bosses, BossId, BossRules, BossSpot, Grade } from './bossApi';

type LngLat = readonly [lng: number, lat: number];

/**
 * One strike: a ring closes on a target. `ms` is when they meet; `x` and `y` are the target's
 * place on the boss's picture (shares of its width and height). `path` is the ring's size on the
 * way, as [share of ms, times the target's size]; without one it closes evenly.
 */
export type Move = { ms: number; x: number; y: number; path?: [number, number][] };

/** Where every ring starts, and where it ends once it has passed the target. */
export const RING_FROM = 2.7;
const EVEN: [number, number][] = [[0, RING_FROM], [1, 1]];
/** Coming, backing off, and coming again. */
const FEINT: [number, number][] = [[0, RING_FROM], [0.4, 1.3], [0.62, 1.95], [1, 1]];
/** Slow, then all at once. */
const LATE: [number, number][] = [[0, RING_FROM], [0.72, 2.05], [1, 1]];

export type BossInfo = {
  name: string;
  /** How it fights, before the fight. */
  fights: string;
  artifact: ArtifactId;
  /** How far off a strike can be, in ms: perfect, and good. */
  perfectMs: number;
  goodMs: number;
  moves: Move[];
};

/** Each boss has its own rhythm, always the same, so it can be learned. */
export const BOSSES: Record<BossId, BossInfo> = {
  brute: {
    name: MONSTERS.brute,
    fights: 'It charges, faster every time.',
    artifact: 'rhinoHorn',
    perfectMs: 85,
    goodMs: 220,
    moves: [
      { ms: 1600, x: 0.5, y: 0.5 },
      { ms: 1400, x: 0.62, y: 0.42 },
      { ms: 1200, x: 0.42, y: 0.55 },
      { ms: 1020, x: 0.58, y: 0.5 },
      { ms: 860, x: 0.5, y: 0.44 },
    ],
  },
  goblin: {
    name: MONSTERS.goblin,
    fights: 'It cheats. Some rings back off before they close.',
    artifact: 'goblinKeys',
    perfectMs: 85,
    goodMs: 220,
    moves: [
      { ms: 1500, x: 0.42, y: 0.56 },
      { ms: 1900, x: 0.6, y: 0.48, path: FEINT },
      { ms: 1300, x: 0.36, y: 0.46 },
      { ms: 1750, x: 0.52, y: 0.6, path: FEINT },
      { ms: 1650, x: 0.58, y: 0.42, path: FEINT },
    ],
  },
  shaman: {
    name: MONSTERS.shaman,
    fights: 'Lightning strikes fast, each time somewhere else.',
    artifact: 'stormAmulet',
    perfectMs: 90,
    goodMs: 220,
    moves: [
      { ms: 1100, x: 0.28, y: 0.4 },
      { ms: 1000, x: 0.7, y: 0.55 },
      { ms: 950, x: 0.5, y: 0.32 },
      { ms: 900, x: 0.3, y: 0.62 },
      { ms: 850, x: 0.68, y: 0.36 },
    ],
  },
  elder: {
    name: MONSTERS.elder,
    fights: 'Slow, then all at once. Wait for it.',
    artifact: 'stoneCrown',
    perfectMs: 75,
    goodMs: 200,
    moves: [
      { ms: 2000, x: 0.5, y: 0.5 },
      { ms: 2100, x: 0.4, y: 0.42, path: LATE },
      { ms: 1800, x: 0.6, y: 0.54 },
      { ms: 2200, x: 0.5, y: 0.44, path: LATE },
      { ms: 1900, x: 0.44, y: 0.56, path: LATE },
    ],
  },
};

/** How long a ring stays after it has met the target: as long as a strike can still be good. */
export function ringMs(info: BossInfo, move: Move): number {
  return move.ms + info.goodMs;
}

/** The ring's size from start (0) to gone (1), for an animation's interpolation. */
export function ringPath(info: BossInfo, move: Move): { inputRange: number[]; outputRange: number[] } {
  const share = move.ms / ringMs(info, move);
  const path = move.path ?? EVEN;
  // Past the target it goes on closing at the speed it came in with.
  const [[t0, s0], [, s1]] = path.slice(-2) as [[number, number], [number, number]];
  const speed = (s0 - s1) / ((1 - t0) * share);
  return {
    inputRange: [...path.map(([t]) => t * share), 1],
    outputRange: [...path.map(([, s]) => s), Math.max(0.35, 1 - speed * (1 - share))],
  };
}

/** How a tap `ms` after the ring appeared lands. */
export function gradeOf(info: BossInfo, move: Move, ms: number): Grade {
  const off = Math.abs(ms - move.ms);
  return off <= info.perfectMs ? 'perfect' : off <= info.goodMs ? 'good' : 'miss';
}

/** What the strikes so far did, as the server counts them (private.fight_boss). */
export function damageOf(strikes: readonly Grade[], attack: number, rules: Pick<BossRules, 'grades' | 'strikes'>): number {
  return strikes.reduce((sum, s) => sum + (attack * rules.grades[s]) / rules.strikes, 0);
}

export type Odds = 'sure' | 'good' | 'hard' | 'no';

/** What it takes to win: anything, good strikes, some perfect ones, or more units. */
export function oddsOf(attack: number, health: number, rules: Pick<BossRules, 'grades'>): Odds {
  if (attack * rules.grades.miss >= health) return 'sure';
  if (attack * rules.grades.good >= health) return 'good';
  return attack * rules.grades.perfect >= health ? 'hard' : 'no';
}

export const ODDS: Record<Odds, string> = {
  sure: 'You can’t lose this one.',
  good: 'Land your strikes and you’ll win.',
  hard: 'You’ll need some perfect strikes.',
  no: 'Too strong for you now. Recruit more units.',
};

export type BossStatus = 'waiting' | 'here' | 'won' | 'lost';

/** Whether the weekend's boss is on its way, here, or already fought. */
export function bossStatus(b: Pick<Bosses, 'fight' | 'opensAt' | 'closesAt'>, now: number): BossStatus {
  if (b.fight) return b.fight.won ? 'won' : 'lost';
  return now >= Date.parse(b.opensAt) && now < Date.parse(b.closesAt) ? 'here' : 'waiting';
}

const HOUR = 3_600_000;

/** When it comes, or how long it stays: "Comes tomorrow", "Leaves in 5 hours". */
export function bossWhen(b: Pick<Bosses, 'opensAt' | 'closesAt'>, now: number): string {
  const opens = Date.parse(b.opensAt);
  const closes = Date.parse(b.closesAt);
  if (now < opens) {
    const hours = Math.ceil((opens - now) / HOUR);
    if (hours <= 1) return 'Comes in less than an hour';
    return hours <= 12 ? `Comes in ${hours} hours` : hours <= 28 ? 'Comes tomorrow' : 'Comes on Saturday';
  }
  const hours = Math.max(0, Math.floor((closes - now) / HOUR));
  if (hours < 1) return 'Leaves within the hour';
  return hours <= 20 ? `Leaves in ${hours} hour${hours === 1 ? '' : 's'}` : 'Here until Sunday night';
}

const PLACES: Record<string, string> = {
  park: 'A park',
  square: 'A square',
  path: 'A path',
  street: 'A street',
  land: 'A street on your land',
};

export function spotName(spot: Pick<BossSpot, 'kind' | 'name'>): string {
  return spot.name ?? PLACES[spot.kind] ?? 'A landmark';
}

/** Meters between two points; plenty exact over a few kilometers. */
export function metersBetween([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const rad = Math.PI / 180;
  const x = (lng2 - lng1) * rad * Math.cos(((lat1 + lat2) / 2) * rad);
  const y = (lat2 - lat1) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

/** "80 m", "650 m", "2.4 km". */
export function distanceText(m: number): string {
  if (m < 995) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

/** Whether the player can fight from here, forgiving some of the phone's own error, as the server does. */
export function inReach(m: number, accuracyM: number, rules: Pick<BossRules, 'radiusM' | 'accuracyM'>): boolean {
  return m <= rules.radiusM + Math.min(Math.max(accuracyM, 0), rules.accuracyM);
}

/** The place nearest `at`, or without it the one near the castle. */
export function nearestSpot(spots: readonly BossSpot[], at: LngLat | null): BossSpot | null {
  if (!at) return spots[0] ?? null;
  return spots.reduce<BossSpot | null>((best, s) => (!best || metersBetween(at, [s.lng, s.lat]) < metersBetween(at, [best.lng, best.lat]) ? s : best), null);
}

/** The boss's places on the map: one icon each, faint until it's here and once it's fought. */
export function bossJson(b: Bosses | null, now: number): string {
  const status = b && bossStatus(b, now);
  return JSON.stringify({
    type: 'FeatureCollection',
    features: (b?.spots ?? []).map((s) => ({
      type: 'Feature',
      properties: {
        id: s.id,
        icon: `boss-${b?.boss}`,
        here: status === 'here',
        label: status === 'here' ? BOSSES[(b as Bosses).boss].name : status === 'waiting' ? 'Saturday' : status === 'won' ? 'Beaten' : 'Next weekend',
      },
      geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
    })),
  });
}

type ArtifactInfo = {
  name: string;
  /** What it does, with its share in percent. */
  gives: (percent: number) => string;
};

const pct = (share: number) => Math.round(share * 100);

export const ARTIFACTS: Record<ArtifactId, ArtifactInfo> = {
  rhinoHorn: { name: 'Rhino Horn', gives: (n) => `+${n}% Attack against lairs and bosses` },
  goblinKeys: { name: 'Goblin Keys', gives: (n) => `+${n}% gold from your Keep every day` },
  stormAmulet: { name: 'Storm Amulet', gives: (n) => `Your army and scouts travel ${n}% faster` },
  stoneCrown: { name: 'Stone Crown', gives: (n) => `+${n}% Defense against surges` },
};

/** What an artifact gives at a share: "+20% Defense against surges". */
export function artifactGives(id: ArtifactId, share: number): string {
  return ARTIFACTS[id].gives(pct(share));
}

/** The share it will have once its pieces are merged: the greater artifact, and any piece left over. */
export function shareMerged(a: Artifact, rules: Pick<BossRules, 'mergePieces'>): number {
  const left = Math.max(0, a.pieces - rules.mergePieces);
  return (a.great[a.stars] ?? a.great[a.great.length - 1]) + a.each * Math.min(left, rules.mergePieces);
}

export function canMerge(a: Artifact, rules: Pick<BossRules, 'mergePieces' | 'maxStars'>): boolean {
  return a.pieces >= rules.mergePieces && a.stars < rules.maxStars;
}

/** Where an artifact stands, in a few words: "1 of 3 pieces", "Ready to merge", "★★". */
export function artifactLine(a: Artifact, rules: Pick<BossRules, 'mergePieces' | 'maxStars'>): string {
  if (canMerge(a, rules)) return 'Ready to merge';
  if (a.stars >= rules.maxStars) return 'Complete';
  const pieces = `${Math.min(a.pieces, rules.mergePieces)} of ${rules.mergePieces} pieces`;
  return a.pieces === 0 && a.stars === 0 ? 'Not found yet' : pieces;
}
