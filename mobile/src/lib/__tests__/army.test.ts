import { describe, expect, it } from '@jest/globals';

import { attackOf, campPlace, marchMinutes, marchPhase, previewBattle, unitsText } from '../army';
import type { ArmyRules, March } from '../armyApi';
import { rules } from '../rules.generated';

// The server's settings (private.camp_settings in *_mist_camps.sql).
const ARMY: ArmyRules = {
  unitSpeedKmh: { pikeman: 4, archer: 4, knight: 8, battlemage: 4, angel: 12 },
  winLossScale: 0.25,
  winLossMin: 0.03,
  winLossMax: 0.25,
  defeatLoss: 0.35,
  neverLost: ['archer'],
  leadRadiusM: 100,
  leadBonus: 0.25,
};

describe('previewBattle', () => {
  it('matches the server: 40 Pikemen beat Defense 45 and lose 3', () => {
    expect(attackOf({ pikeman: 40 })).toBe(40 * rules.units.pikeman.attack);
    expect(previewBattle({ pikeman: 40 }, 45, ARMY)).toMatchObject({ won: true, attack: 80, lost: { pikeman: 3 } });
  });

  it('loses 35% of each unit in a defeat, never Archers', () => {
    expect(previewBattle({ pikeman: 37, archer: 10 }, 400, ARMY)).toMatchObject({ won: false, lost: { pikeman: 12, archer: 0 } });
  });

  it('adds the lead bonus when the player leads the charge', () => {
    expect(previewBattle({ pikeman: 20 }, 45, ARMY).won).toBe(false);
    expect(previewBattle({ pikeman: 20 }, 45, ARMY, true)).toMatchObject({ won: true, attack: 50 });
  });

  it('loses fewer the more the army outnumbers the camp, within the bounds', () => {
    expect(previewBattle({ pikeman: 1000 }, 45, ARMY).lossShare).toBe(ARMY.winLossMin);
    expect(previewBattle({ pikeman: 23 }, 45, ARMY).lossShare).toBeLessThanOrEqual(ARMY.winLossMax);
  });
});

describe('marchMinutes', () => {
  it('marches at the slowest unit, rounded to minutes; null with nobody', () => {
    expect(marchMinutes({ pikeman: 5, knight: 2 }, 800, ARMY)).toBe(12);
    expect(marchMinutes({ knight: 2 }, 800, ARMY)).toBe(6);
    expect(marchMinutes({}, 800, ARMY)).toBeNull();
  });
});

describe('marchPhase', () => {
  const march: March = {
    id: 1,
    campId: 1,
    units: { pikeman: 10 },
    attack: 20,
    departedAt: '2026-12-09T12:00:00Z',
    arriveAt: '2026-12-09T12:12:00Z',
    returnAt: '2026-12-09T12:24:00Z',
    status: 'marching',
    result: null,
  };
  const at = (min: number) => Date.parse('2026-12-09T12:00:00Z') + min * 60_000;

  it('moves out, then back, then is home', () => {
    expect(marchPhase(march, at(6))).toEqual({ status: 'marching', along: 0.5, until: march.arriveAt });
    expect(marchPhase(march, at(18))).toEqual({ status: 'returning', along: 0.5, until: march.returnAt });
    expect(marchPhase(march, at(30))).toEqual({ status: 'home', along: 0, until: null });
  });
});

describe('words', () => {
  it('names where a camp is and who marches', () => {
    expect(campPlace({ name: 'Planty Park', spotKind: 'park' })).toBe('at Planty Park');
    expect(campPlace({ name: null, spotKind: 'park' })).toBe('in a park');
    expect(unitsText({ pikeman: 12, archer: 1 })).toBe('12 Pikemen and 1 Archer');
  });
});
