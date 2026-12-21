// What the app says about the Watchtower's scouts (docs/scouts.md), for its screen and the castle's
// panel on the map.
import { formatResources } from './kingdom';
import type { Direction, ScoutResult, Scouts } from './scoutsApi';

export const DIRECTION_NAMES: Record<Direction, string> = {
  N: 'north',
  NE: 'northeast',
  E: 'east',
  SE: 'southeast',
  S: 'south',
  SW: 'southwest',
  W: 'west',
  NW: 'northwest',
};

/** The time of day a scout is back, in the phone's own style. */
export const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Who's out, in one line; null when every scout is home. */
export function scoutsOut(scouts: Scouts | null): string | null {
  const next = scouts?.missions[0];
  if (!scouts || !next) return null;
  if (scouts.missions.length === 1) return `Scout going ${DIRECTION_NAMES[next.direction]}, back at ${clock(next.returnAt)}`;
  return `${scouts.missions.length} scouts out, the next one back at ${clock(next.returnAt)}`;
}

/** Why a scout couldn't leave, and what to do about it; null when they did. */
export function scoutFailure(r: ScoutResult): string | null {
  if (r.ok) return null;
  switch (r.reason) {
    case 'no_scouts':
      return 'All your scouts are out.';
    case 'scouted':
      return `You’ve scouted that way this week. It opens again ${new Date(r.until).toLocaleDateString('en-US', { weekday: 'long' })}.`;
    case 'not_enough':
      return `Missing ${formatResources(r.missing)}.`;
    case 'no_home':
      return 'Go for a walk to claim land first.';
    case 'needs_watchtower':
      return 'Build a Watchtower first.';
  }
}
