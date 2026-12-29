// Weekend bosses and their artifacts, worked out for the screen (docs/bosses.md): what each one is
// called and how it fights, when it's here, how far it stands, how a strike lands, and what an
// artifact gives. No React and no images, so it can be tested; the art is in components/boss-art.ts.

import { MONSTERS } from './army';
import type { Artifact, ArtifactId, Bosses, BossId, BossRules, BossSpot, Grade } from './bossApi';

type LngLat = readonly [lng: number, lat: number];

/** Where a ring comes from: closing in from outside, opening up from the middle, or one of each at once. */
export type RingFrom = 'out' | 'in' | 'both';

/**
 * One strike: a ring meets a target. `ms` is when; `x` and `y` are the target's place on the
 * boss's picture (shares of its width and height). `path` is how far the ring has come on the way,
 * as [share of ms, share of the distance]; without one it moves evenly.
 */
export type Move = { ms: number; x: number; y: number; from?: RingFrom; path?: [number, number][] };

/** Where rings start, times the target's size: the one from outside, and the one from the middle. */
export const RING_START = { out: 2.7, in: 0.12 };
const EVEN: [number, number][] = [[0, 0], [1, 1]];
/** Coming, backing off, and coming again. */
const FEINT: [number, number][] = [[0, 0], [0.4, 0.82], [0.62, 0.44], [1, 1]];
/** Slow, then all at once. */
const LATE: [number, number][] = [[0, 0], [0.72, 0.38], [1, 1]];
/** A ring that has passed the target goes this much farther at most. */
const PAST = 1.35;

export type BossInfo = {
  name: string;
  /** How it fights, before the fight. */
  fights: string;
  artifact: ArtifactId;
  /** How far off a strike can be, in ms: perfect, good, and a graze. */
  perfectMs: number;
  goodMs: number;
  grazeMs: number;
  moves: Move[];
};

/** Each boss has its own rhythm, always the same, so it can be learned. */
export const BOSSES: Record<BossId, BossInfo> = {
  brute: {
    name: MONSTERS.brute,
    fights: 'It charges, faster every time.',
    artifact: 'rhinoHorn',
    perfectMs: 60,
    goodMs: 130,
    grazeMs: 230,
    moves: [
      { ms: 1500, x: 0.5, y: 0.5 },
      { ms: 1380, x: 0.62, y: 0.42, from: 'in' },
      { ms: 1260, x: 0.42, y: 0.55 },
      { ms: 1150, x: 0.58, y: 0.5, from: 'in' },
      { ms: 1050, x: 0.5, y: 0.44, from: 'both' },
      { ms: 960, x: 0.38, y: 0.48 },
      { ms: 880, x: 0.62, y: 0.54, from: 'in' },
      { ms: 820, x: 0.5, y: 0.46, from: 'both' },
    ],
  },
  goblin: {
    name: MONSTERS.goblin,
    fights: 'It cheats. Some rings back off before they strike.',
    artifact: 'goblinKeys',
    perfectMs: 60,
    goodMs: 130,
    grazeMs: 230,
    moves: [
      { ms: 1450, x: 0.42, y: 0.56 },
      { ms: 1900, x: 0.6, y: 0.48, path: FEINT },
      { ms: 1300, x: 0.36, y: 0.46, from: 'in' },
      { ms: 1800, x: 0.52, y: 0.6, from: 'in', path: FEINT },
      { ms: 1150, x: 0.58, y: 0.42 },
      { ms: 1700, x: 0.4, y: 0.5, from: 'both', path: FEINT },
      { ms: 1200, x: 0.62, y: 0.56, from: 'in' },
      { ms: 1650, x: 0.5, y: 0.44, path: FEINT },
    ],
  },
  shaman: {
    name: MONSTERS.shaman,
    fights: 'Lightning strikes fast, each time somewhere else.',
    artifact: 'stormAmulet',
    perfectMs: 60,
    goodMs: 130,
    grazeMs: 230,
    moves: [
      { ms: 1150, x: 0.28, y: 0.4 },
      { ms: 1050, x: 0.7, y: 0.55, from: 'in' },
      { ms: 1000, x: 0.5, y: 0.32 },
      { ms: 950, x: 0.3, y: 0.62, from: 'both' },
      { ms: 920, x: 0.68, y: 0.36, from: 'in' },
      { ms: 900, x: 0.4, y: 0.3 },
      { ms: 870, x: 0.6, y: 0.64, from: 'in' },
      { ms: 840, x: 0.5, y: 0.45, from: 'both' },
    ],
  },
  elder: {
    name: MONSTERS.elder,
    fights: 'Slow, then all at once. Wait for it.',
    artifact: 'stoneCrown',
    perfectMs: 55,
    goodMs: 120,
    grazeMs: 220,
    moves: [
      { ms: 2000, x: 0.5, y: 0.5 },
      { ms: 2100, x: 0.4, y: 0.42, path: LATE },
      { ms: 1800, x: 0.6, y: 0.54, from: 'in' },
      { ms: 2200, x: 0.5, y: 0.44, from: 'in', path: LATE },
      { ms: 1900, x: 0.44, y: 0.56, path: LATE },
      { ms: 1500, x: 0.58, y: 0.42, from: 'both' },
      { ms: 2000, x: 0.42, y: 0.5, from: 'in', path: LATE },
      { ms: 1700, x: 0.5, y: 0.5, from: 'both', path: LATE },
    ],
  },
};

/** Below half its health a boss is furious, and its rings take this share of their time. */
const FURIOUS = 0.85;

export function isFurious(damage: number, health: number): boolean {
  return damage >= health / 2;
}

/** The boss's strike number `i`, as fast as it is by then. */
export function moveOf(info: BossInfo, i: number, furious: boolean): Move {
  const move = info.moves[i] ?? info.moves[0];
  return furious ? { ...move, ms: Math.round(move.ms * FURIOUS) } : move;
}

/** How long a ring stays after it has met the target: as long as a strike can still land. */
export function ringMs(info: BossInfo, move: Move): number {
  return move.ms + info.grazeMs;
}

/**
 * A ring's size from start (0) to gone (1), for an animation's interpolation: the one from outside,
 * or the one from the middle. Both are the target's size at the same moment.
 */
export function ringPath(info: BossInfo, move: Move, from: 'out' | 'in'): { inputRange: number[]; outputRange: number[] } {
  const share = move.ms / ringMs(info, move);
  const path = move.path ?? EVEN;
  // Past the target it goes on at the speed it came in with.
  const [[t0, d0], [, d1]] = path.slice(-2) as [[number, number], [number, number]];
  const speed = (d1 - d0) / ((1 - t0) * share);
  const start = RING_START[from];
  const size = (d: number) => start + (1 - start) * d;
  return {
    inputRange: [...path.map(([t]) => t * share), 1],
    outputRange: [...path.map(([, d]) => size(d)), size(Math.min(PAST, 1 + speed * (1 - share)))],
  };
}

/** How a tap `ms` after the ring appeared lands. */
export function gradeOf(info: BossInfo, move: Move, ms: number): Grade {
  const off = Math.abs(ms - move.ms);
  return off <= info.perfectMs ? 'perfect' : off <= info.goodMs ? 'good' : off <= info.grazeMs ? 'graze' : 'miss';
}

/** What the strikes so far did, as the server counts them (private.fight_boss): each up to a share of its health. */
export function damageOf(strikes: readonly Grade[], attack: number, health: number, rules: Pick<BossRules, 'grades' | 'strikes' | 'maxShare'>): number {
  return strikes.reduce((sum, s) => sum + Math.min((attack * rules.grades[s]) / rules.strikes, health * rules.maxShare), 0);
}

/** Whether that's enough. Five fifths may add up to a hair less than the whole. */
export function isDown(damage: number, health: number): boolean {
  return damage >= health - 1e-6;
}

/** How many units at home the strikes cost, as the server counts them (private.boss_losses). */
export function unitsLost(strikes: readonly Grade[], atRisk: number, rules: Pick<BossRules, 'losses'>): number {
  const permille = strikes.reduce((sum, s) => sum + rules.losses[s], 0);
  return Math.floor((atRisk * Math.min(permille, 1000) + 500) / 1000);
}

export type Odds = 'easy' | 'good' | 'hard' | 'no';

/** What it takes to win: grazes, good strikes, some perfect ones (at least this many), or more units. */
export function oddsOf(attack: number, health: number, rules: Pick<BossRules, 'grades' | 'strikes'>): { odds: Odds; perfects: number } {
  const { graze, good, perfect } = rules.grades;
  const perfects = Math.max(0, Math.ceil(((health / attack - good) * rules.strikes) / (perfect - good) - 1e-6));
  if (attack * graze >= health) return { odds: 'easy', perfects };
  if (perfects === 0) return { odds: 'good', perfects };
  return { odds: perfects <= rules.strikes ? 'hard' : 'no', perfects };
}

export function oddsText({ odds, perfects }: { odds: Odds; perfects: number }): string {
  switch (odds) {
    case 'easy':
      return 'You’re much stronger than it.';
    case 'good':
      return 'Land your strikes and you’ll win.';
    case 'hard':
      return `You’ll need ${perfects} perfect strike${perfects === 1 ? '' : 's'} or more.`;
    case 'no':
      return 'Too strong for you now. Recruit more units.';
  }
}

const HOUR = 3_600_000;

/** The weekend's boss shows itself on Thursday, two days before it comes. Until then nobody's told who's next. */
export const SHOWN_BEFORE_MS = 48 * HOUR;

export function bossShown(b: Pick<Bosses, 'opensAt'>, now: number): boolean {
  return now >= Date.parse(b.opensAt) - SHOWN_BEFORE_MS;
}

/** What's worth a card on the map: on Thursday who's coming, and on the weekend that it's here. */
export function bossNews(b: Pick<Bosses, 'fight' | 'opensAt' | 'closesAt'>, now: number): 'coming' | 'here' | null {
  if (bossStatus(b, now) === 'here') return 'here';
  const sinceShown = now - (Date.parse(b.opensAt) - SHOWN_BEFORE_MS);
  return !b.fight && sinceShown >= 0 && sinceShown < 24 * HOUR ? 'coming' : null;
}

/** After a fight, until the next one shows itself. */
export const NEXT_BOSS = 'The next boss shows up on Thursday.';

export type BossStatus = 'waiting' | 'here' | 'won' | 'lost';

/** Whether the weekend's boss is on its way, here, or already fought. */
export function bossStatus(b: Pick<Bosses, 'fight' | 'opensAt' | 'closesAt'>, now: number): BossStatus {
  if (b.fight) return b.fight.won ? 'won' : 'lost';
  return now >= Date.parse(b.opensAt) && now < Date.parse(b.closesAt) ? 'here' : 'waiting';
}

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

/** The boss on the map from Thursday on: its icon at its place, faint until it's here and once it's fought. */
export function bossJson(b: Bosses | null, now: number): string {
  if (!b?.spot || !bossShown(b, now)) return JSON.stringify({ type: 'FeatureCollection', features: [] });
  const status = bossStatus(b, now);
  return JSON.stringify({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          icon: `boss-${b.boss}`,
          here: status === 'here',
          label: status === 'here' ? BOSSES[b.boss].name : status === 'waiting' ? 'Saturday' : status === 'won' ? 'Beaten' : 'Got away',
        },
        geometry: { type: 'Point', coordinates: [b.spot.lng, b.spot.lat] },
      },
    ],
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
