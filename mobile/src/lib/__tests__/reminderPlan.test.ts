import { describe, expect, it } from '@jest/globals';

import { planReminders, type ReminderFacts } from '../reminderPlan';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/** Local times, as a player's phone has them. December 22, 2026 is a Tuesday. */
const at = (day: number, hour = 0, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const iso = (t: number) => new Date(t).toISOString();

const bosses: ReminderFacts['bosses'] = {
  boss: 'goblin',
  next: 'shaman',
  opensAt: iso(at(26)),
  closesAt: iso(at(28)),
  spot: { id: 1, kind: 'landmark', name: 'Old Port', lng: 0, lat: 0, distanceM: 900 },
};
const facts: ReminderFacts = { bosses, canRaid: true };
const when = (t: number) => {
  const d = new Date(t);
  return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

describe('planReminders', () => {
  it('plans Saturday morning and Wednesday evening for three weeks, then stops', () => {
    const plan = planReminders(at(22, 12), facts);
    expect(plan.map((r) => when(r.at))).toEqual(['Wed 17:30', 'Sat 10:00', 'Wed 17:30', 'Sat 10:00', 'Wed 17:30', 'Sat 10:00']);
    expect(plan.every((r) => r.at < at(22, 12) + 3 * WEEK)).toBe(true);
  });

  it('never shows more than two in seven days, whenever the app was opened', () => {
    // Every hour of two weeks, over the end of daylight saving where the tests run in such a place.
    for (const start of [at(14), new Date(2026, 9, 20).getTime(), new Date(2027, 2, 8).getTime()]) {
      for (let h = 0; h < 14 * 24; h++) {
        const now = start + h * HOUR;
        // What it planned the last time counts too: shown until the app was opened again.
        const before = planReminders(now - 3 * DAY, facts).filter((r) => r.at <= now);
        const times = [...before, ...planReminders(now, facts)].map((r) => r.at);
        for (const t of times) expect(times.filter((u) => u >= t && u < t + WEEK - HOUR).length).toBeLessThanOrEqual(2);
        for (const t of times.slice(before.length)) expect(t).toBeGreaterThan(now);
      }
    }
  });

  it('leaves somebody alone who has just played', () => {
    // Tuesday night: Wednesday evening is less than a day away.
    expect(when(planReminders(at(22, 22), facts)[0]!.at)).toBe('Sat 10:00');
    // Opened on the boss's Saturday, before ten: the app has told them.
    expect(when(planReminders(at(26, 8), facts)[0]!.at)).toBe('Wed 17:30');
    // Friday night: they haven't seen it yet.
    expect(planReminders(at(25, 23), facts)[0]).toMatchObject({ at: at(26, 10), opens: 'boss' });
  });

  it('names this weekend’s boss with its place, the next one, and nobody after that', () => {
    const boss = planReminders(at(22, 22), facts).filter((r) => r.opens === 'boss');
    expect(boss.map((r) => r.title)).toEqual(['The Goblin Trickster is here', 'The Storm Shaman is here', 'The weekend boss is here']);
    expect(boss[0]!.body).toContain('at Old Port before Sunday night');
    expect(boss[1]!.body).not.toContain('Old Port');
  });

  it('works without knowing the boss, or a name for its place', () => {
    expect(planReminders(at(22, 22), { bosses: null, canRaid: false })[0]).toMatchObject({ title: 'The weekend boss is here' });
    const street = { ...bosses!, spot: { ...bosses!.spot!, name: null } };
    expect(planReminders(at(22, 22), { bosses: street, canRaid: false })[0]!.body).toMatch(/^Fight it before Sunday night/);
  });

  it('takes turns between a chest and a lair, and skips lairs without an army', () => {
    const walks = (canRaid: boolean) =>
      planReminders(at(22, 12), { bosses, canRaid })
        .filter((r) => r.opens === 'activity')
        .map((r) => (r.title.includes('army') ? 'lair' : 'chest'));
    expect(new Set(walks(true)).size).toBe(2);
    expect(walks(true)[0]).toBe(walks(true)[2]);
    expect(walks(false)).toEqual(['chest', 'chest', 'chest']);
  });

  it('gives a day the same id each time, so planning again replaces it', () => {
    const [a, b] = [planReminders(at(20, 12), facts), planReminders(at(21, 15), facts)];
    const saturday = (plan: typeof a) => plan.find((r) => r.at === at(26, 10))?.id;
    expect(saturday(a)).toBe('reminder-boss-2026-12-26');
    expect(saturday(b)).toBe(saturday(a));
    expect(new Set(a.map((r) => r.id)).size).toBe(a.length);
  });
});
