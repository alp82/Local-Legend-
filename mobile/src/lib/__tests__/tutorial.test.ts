import { describe, expect, it } from '@jest/globals';

import { buildingUnlock } from '../buildingUnlocks';
import { type BuildingId, rules } from '../rules.generated';
import { currentStep, NO_TUTORIAL, parseProgress, stepsSeenDone, TUTORIAL_PATHS, TUTORIAL_STEPS, type TutorialProgress, withSeen } from '../tutorial';

const ON: TutorialProgress = { on: true, done: [], finished: false };

describe('first steps', () => {
  it('are five, from the town to the first raid, each on a tab', () => {
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual(['barracks', 'recruit', 'walls', 'walk', 'lair']);
    for (const s of TUTORIAL_STEPS) expect(TUTORIAL_PATHS[s.place]).toMatch(/^\//);
  });

  it('read what a screen saw as steps done', () => {
    expect(stepsSeenDone({})).toEqual([]);
    expect(stepsSeenDone({ buildings: { keep: 1, barracks: 0, walls: 0 }, soldiers: 0 })).toEqual([]);
    expect(stepsSeenDone({ buildings: { barracks: 1, walls: 2 }, soldiers: 4 })).toEqual(['barracks', 'recruit', 'walls']);
    expect(stepsSeenDone({ hasLand: true, raided: true })).toEqual(['walk', 'lair']);
  });

  it('show the first step not done, whatever order they were done in', () => {
    expect(currentStep([])?.id).toBe('barracks');
    expect(currentStep(['barracks', 'walk'])?.id).toBe('recruit');
    expect(currentStep(['barracks', 'recruit', 'walls', 'walk'])?.id).toBe('lair');
    expect(currentStep(TUTORIAL_STEPS.map((s) => s.id))).toBeNull();
  });

  it('tick off only while running, and keep what was done', () => {
    expect(withSeen(NO_TUTORIAL, { hasLand: true })).toBe(NO_TUTORIAL);
    const finished = { ...ON, finished: true };
    expect(withSeen(finished, { hasLand: true })).toBe(finished);

    const a = withSeen(ON, { hasLand: true });
    expect(a.done).toEqual(['walk']);
    // A later sighting without land doesn't undo it, and keeps step order.
    const b = withSeen(a, { buildings: { barracks: 1 }, hasLand: false });
    expect(b.done).toEqual(['barracks', 'walk']);
    // Nothing new: the same object, so nothing re-renders.
    expect(withSeen(b, { buildings: { barracks: 1 } })).toBe(b);
  });

  it('read back from the phone, and anything unreadable is no tutorial', () => {
    expect(parseProgress(null)).toEqual(NO_TUTORIAL);
    expect(parseProgress('not json')).toEqual(NO_TUTORIAL);
    expect(parseProgress(JSON.stringify({ on: true, done: ['walk', 'flying'], finished: false }))).toEqual({ on: true, done: ['walk'], finished: false });
  });
});

describe('new building cards', () => {
  const ids = Object.keys(rules.buildings) as BuildingId[];

  it('say what every building but the Keep opens', () => {
    expect(buildingUnlock('keep')).toBeNull();
    for (const id of ids.filter((b) => b !== 'keep')) {
      const u = buildingUnlock(id);
      expect(u?.lines.length).toBeGreaterThan(0);
      for (const line of u?.lines ?? []) expect(line).not.toMatch(/undefined|NaN/);
    }
  });

  it('take their numbers from level 1 of the rules', () => {
    expect(buildingUnlock('watchtower')).toMatchObject({ action: 'Send a scout' });
    expect(buildingUnlock('watchtower')?.lines.join(' ')).toContain(`${rules.buildings.watchtower.levels[0].effects.mistSightM} m into the Mist`);
    expect(buildingUnlock('walls')?.lines[0]).toContain(`${rules.buildings.walls.levels[0].effects.defense} Defense`);
    expect(buildingUnlock('treasury')?.lines[0]).toBe('Hold up to 5,000 gold, 60 wood and 60 stone.');
    expect(buildingUnlock('mageGuild')?.lines[0]).toContain('Lure');
    expect(buildingUnlock('stable')?.lines[0]).toContain(`level ${rules.units.knight.buildingLevel}`);
  });
});
