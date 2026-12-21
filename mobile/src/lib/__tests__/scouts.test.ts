import { describe, expect, it } from '@jest/globals';

import type { Economy } from '../economyApi';
import { clock, scoutFailure, scoutsOut } from '../scouts';
import type { Direction, ScoutMission, Scouts } from '../scoutsApi';

const mission = (id: number, direction: Direction, returnAt: string): ScoutMission => ({
  id,
  direction,
  rangeM: 1000,
  departedAt: '2026-12-21T10:00:00Z',
  returnAt,
  back: false,
  result: null,
});
const scouts = (missions: ScoutMission[]): Scouts => ({ total: 2, out: missions.length, costGold: 150, rangeM: 1000, tripMinutes: 20, missions, reports: [] });
const economy = {} as Economy;

describe('scouts on the way', () => {
  it('say nothing while they’re all home, or not loaded', () => {
    expect(scoutsOut(null)).toBeNull();
    expect(scoutsOut(scouts([]))).toBeNull();
  });

  it('name the way one went and when they’re back', () => {
    const back = '2026-12-21T10:20:00Z';
    expect(scoutsOut(scouts([mission(1, 'NE', back)]))).toBe(`Scout going northeast, back at ${clock(back)}`);
  });

  it('count several, with the next one back', () => {
    const back = '2026-12-21T10:20:00Z';
    expect(scoutsOut(scouts([mission(1, 'N', back), mission(2, 'S', '2026-12-21T10:30:00Z')]))).toBe(`2 scouts out, the next one back at ${clock(back)}`);
  });
});

describe('a scout who couldn’t leave', () => {
  const at = { scouts: scouts([]), economy };

  it('is no failure when they left', () => {
    expect(scoutFailure({ ...at, ok: true, duplicate: false, mission: mission(1, 'N', '2026-12-21T10:20:00Z') })).toBeNull();
  });

  it('says why', () => {
    expect(scoutFailure({ ...at, ok: false, reason: 'no_scouts', nextBackAt: '2026-12-21T10:20:00Z' })).toBe('All your scouts are out.');
    expect(scoutFailure({ ...at, ok: false, reason: 'scouted', until: '2026-12-25T12:00:00' })).toBe('You’ve scouted that way this week. It opens again Friday.');
    expect(scoutFailure({ ...at, ok: false, reason: 'not_enough', missing: { gold: 50 } })).toBe('Missing 50 gold.');
    expect(scoutFailure({ ...at, ok: false, reason: 'no_home' })).toBe('Go for a walk to claim land first.');
    expect(scoutFailure({ ...at, ok: false, reason: 'needs_watchtower' })).toBe('Build a Watchtower first.');
  });
});
