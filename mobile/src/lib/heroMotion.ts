// How the hero on the map moves (components/hero-map-marker.tsx): which fixes to believe, whether
// the player stands, walks or runs, where the hero glides to and which way he faces.
//
// It only draws: the claimed land, the walking pay and everything else come from the tracking
// (lib/tracking.ts) and the server, never from here. Pure functions over a small state, so the
// rules can be tested without a phone.
//
// GPS drift is the enemy: a phone lying still reports fixes a few meters apart, now and then with
// a made-up speed. So:
//   - fixes worse than maxAccuracyM don't count toward the pace, and move the hero only when they
//     put the player farther off than their own accuracy;
//   - the speed is the phone's own (Doppler, steady when standing) where it gives one, else the
//     straight-line distance over the last windowMs, counted only when the path there is mostly
//     straight: drift zig-zags around a spot;
//   - walking starts only after the speed stays at walkFromMps for startAfterMs, and stops after it
//     stays under idleBelowMps for stopAfterMs, or after stillAfterMs without a new fix (a still
//     phone stops sending them);
//   - standing, the hero doesn't follow fixes closer than driftM.

export type Gait = 'idle' | 'walk' | 'run';
/** 1: as painted, walking toward the right of the screen. -1: mirrored, toward the left. */
export type Facing = 1 | -1;
export type LngLat = [lng: number, lat: number];

export type Fix = {
  /** Epoch ms. */
  t: number;
  lng: number;
  lat: number;
  /** Horizontal accuracy in meters, or null if unknown. */
  acc: number | null;
  /** Speed in m/s from the phone, or null (iOS reports -1 when it has none). */
  speed: number | null;
};

export const HERO_MOTION = {
  /** Fixes less accurate than this are ignored. */
  maxAccuracyM: 25,
  /** Walking starts at this speed… */
  walkFromMps: 0.7,
  /** …and stops below this one: the gap keeps a slow stroll from flickering. */
  idleBelowMps: 0.4,
  /** Running from here (9.4 km/h), back to walking below 85% of it. */
  runFromMps: 2.6,
  /** How long the speed must stay up before the hero starts walking. */
  startAfterMs: 1500,
  /** How long it must stay down before he stops. */
  stopAfterMs: 3000,
  /** Without a new fix this long, the player is standing. */
  stillAfterMs: 6000,
  /** The distance-based speed looks this far back. */
  windowMs: 5000,
  /** Standing, the hero ignores fixes closer than this. */
  driftM: 4,
  /** Farther than this (a first fix, a tunnel), the hero jumps instead of gliding. */
  jumpM: 100,
  /** A glide lasts as long as the gap between fixes, within these. */
  minGlideMs: 300,
  maxGlideMs: 1500,
  /** Sideways movement on screen between two fixes that turns the hero around. */
  turnM: 1,
  /**
   * Without a speed from the phone, the window's path must be this straight (its start-to-end
   * distance over the length walked) to count: walking heads somewhere, drift zig-zags.
   */
  straightness: 0.6,
} as const;

export type HeroMotion = {
  /** Where the hero is headed (the last fix he followed), or null before the first fix. */
  at: LngLat | null;
  gait: Gait;
  facing: Facing;
  /** Accepted fixes within the speed window, oldest first. */
  recent: Fix[];
  /** Since when the speed has been at walking pace (while standing), or under it (while moving). */
  since: number | null;
  /** When the last accepted fix came. */
  lastFixAt: number | null;
};

export const STILL: HeroMotion = { at: null, gait: 'idle', facing: 1, recent: [], since: null, lastFixAt: null };

/** What the hero should do after a fix: glide (or jump, ms 0) to `to`, or stay. */
export type Move = { to: LngLat; ms: number } | null;

const R = 6_371_000;
const RAD = Math.PI / 180;

/** East and north meters from `a` to `b`. */
export function offsetM(a: LngLat, b: LngLat): [east: number, north: number] {
  const lat = ((a[1] + b[1]) / 2) * RAD;
  return [(b[0] - a[0]) * RAD * R * Math.cos(lat), (b[1] - a[1]) * RAD * R];
}

export function distanceM(a: LngLat, b: LngLat) {
  const [e, n] = offsetM(a, b);
  return Math.hypot(e, n);
}

/**
 * Meters a move from `a` to `b` goes toward the right of the screen, on a map turned to `bearing`
 * (degrees clockwise from north: the direction at the top of the screen).
 */
export function screenRightM(a: LngLat, b: LngLat, bearing: number) {
  const [e, n] = offsetM(a, b);
  return e * Math.cos(bearing * RAD) - n * Math.sin(bearing * RAD);
}

/** The speed to judge the gait by, in m/s, or null without enough to go on. */
export function speedOf(recent: Fix[], m = HERO_MOTION): number | null {
  const last = recent[recent.length - 1];
  if (!last) return null;
  if (last.speed !== null && last.speed >= 0) return last.speed;
  const first = recent[0];
  const dt = last.t - first.t;
  if (dt < m.windowMs / 2) return null;
  const net = distanceM([first.lng, first.lat], [last.lng, last.lat]);
  let path = 0;
  for (let i = 1; i < recent.length; i++) path += distanceM([recent[i - 1].lng, recent[i - 1].lat], [recent[i].lng, recent[i].lat]);
  if (path > 0 && net / path < m.straightness) return 0;
  return net / (dt / 1000);
}

/** The gait the speed asks for now, before the delays. */
function wanted(gait: Gait, speed: number, m: typeof HERO_MOTION): Gait {
  if (gait === 'idle') return speed >= m.runFromMps ? 'run' : speed >= m.walkFromMps ? 'walk' : 'idle';
  if (speed < m.idleBelowMps) return 'idle';
  if (gait === 'run') return speed < m.runFromMps * 0.85 ? 'walk' : 'run';
  return speed >= m.runFromMps ? 'run' : 'walk';
}

/** Moves between gaits, with the delays that keep drift from flickering them. */
function settleGait(s: HeroMotion, speed: number | null, now: number, m: typeof HERO_MOTION): HeroMotion {
  const want = speed === null ? s.gait : wanted(s.gait, speed, m);
  if (s.gait === 'idle') {
    if (want === 'idle') return s.since === null ? s : { ...s, since: null };
    const since = s.since ?? now;
    return now - since >= m.startAfterMs ? { ...s, gait: want, since: null } : { ...s, since };
  }
  if (want === 'idle') {
    const since = s.since ?? now;
    return now - since >= m.stopAfterMs ? { ...s, gait: 'idle', since: null } : { ...s, since };
  }
  // Walking and running switch straight away: both are moving, and the change is only the pace.
  return { ...s, gait: want, since: null };
}

/** Takes a fix: the new state, and where the hero goes. */
export function onFix(s: HeroMotion, fix: Fix, bearing: number, m = HERO_MOTION): { state: HeroMotion; move: Move } {
  if (s.lastFixAt !== null && fix.t <= s.lastFixAt) return { state: s, move: null };
  const to: LngLat = [fix.lng, fix.lat];
  if (fix.acc !== null && fix.acc > m.maxAccuracyM) {
    // A rough fix says nothing about the pace, but the hero still has to be somewhere: it places
    // him at first, and moves him when it puts the player clearly elsewhere (indoors, between
    // tall buildings, rough fixes may be all there is).
    if (s.at !== null && distanceM(s.at, to) <= fix.acc) return { state: s, move: null };
    const ms = s.at === null || distanceM(s.at, to) > m.jumpM ? 0 : m.maxGlideMs;
    return { state: { ...s, at: to, lastFixAt: fix.t }, move: { to, ms } };
  }
  const recent = [...s.recent.filter((f) => fix.t - f.t <= m.windowMs), fix];
  let next = settleGait({ ...s, recent, lastFixAt: fix.t }, speedOf(recent, m), fix.t, m);

  if (s.at === null) return { state: { ...next, at: to }, move: { to, ms: 0 } };
  const d = distanceM(s.at, to);
  if (d > m.jumpM) return { state: { ...next, at: to }, move: { to, ms: 0 } };
  if (next.gait === 'idle' && d < m.driftM) return { state: next, move: null };

  if (next.gait !== 'idle') {
    const right = screenRightM(s.at, to, bearing);
    if (Math.abs(right) >= m.turnM) next = { ...next, facing: right > 0 ? 1 : -1 };
  }
  const gap = s.lastFixAt === null ? m.maxGlideMs : fix.t - s.lastFixAt;
  return { state: { ...next, at: to }, move: { to, ms: Math.min(m.maxGlideMs, Math.max(m.minGlideMs, gap)) } };
}

/** Called now and then between fixes: a phone that stops sending fixes is standing still. */
export function onTick(s: HeroMotion, now: number, m = HERO_MOTION): HeroMotion {
  if (s.gait === 'idle' || s.lastFixAt === null) return s;
  if (now - s.lastFixAt >= m.stillAfterMs) return { ...s, gait: 'idle', since: null, recent: [] };
  return s;
}

/** Animation frames a second for each gait (the spec: idle about 4, walking 8–10, running 12–14). */
export const HERO_FPS: Record<Gait, number> = { idle: 4, walk: 9, run: 13 };
