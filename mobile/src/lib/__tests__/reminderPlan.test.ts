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
  weakTo: 'archer',
  next: 'shaman',
  nextWeakTo: 'knight',
  opensAt: iso(at(26, 4)),
  spot: { id: 1, kind: 'landmark', name: 'Old Port', lng: 0, lat: 0, distanceM: 900 },
};
const facts: ReminderFacts = { bosses, canRaid: true };
const when = (t: number) => {
  const d = new Date(t);
  return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

describe('planReminders', () => {
  it('plans Monday and Thursday evening for three weeks, then stops', () => {
    const plan = planReminders(at(22, 12), facts);
    expect(plan.map((r) => when(r.at))).toEqual(['Thu 17:30', 'Mon 17:30', 'Thu 17:30', 'Mon 17:30', 'Thu 17:30', 'Mon 17:30']);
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
    // Sunday night: Monday evening is less than a day away.
    expect(when(planReminders(at(27, 22), facts)[0]!.at)).toBe('Thu 17:30');
    // Opened on Thursday, before half past five: the map has shown them who's coming.
    expect(when(planReminders(at(24, 8), facts)[0]!.at)).toBe('Mon 17:30');
    // Wednesday night: they can't have seen it yet.
    expect(planReminders(at(23, 23), facts)[0]).toMatchObject({ at: at(24, 17, 30), opens: 'boss' });
  });

  it('speaks of the next boss on Thursdays only', () => {
    for (let day = 14; day < 28; day++) {
      for (const r of planReminders(at(day, 12), facts)) expect(new Date(r.at).getDay() === 4).toBe(r.opens === 'boss');
    }
  });

  it('names this weekend’s boss with its place and its weakness, then the next one, and nobody after that', () => {
    const boss = planReminders(at(22, 22), facts).filter((r) => r.opens === 'boss');
    expect(boss.map((r) => r.picture)).toEqual(['goblin', 'shaman', 'boss']);
    expect(boss[0]).toMatchObject({ title: 'The Goblin Trickster is up to something', body: 'Catch it at Old Port on Saturday. Archers make it pay, so recruit some today.' });
    expect(boss[1]!.body).toBe('The Storm Shaman strikes near you on Saturday. Get your Knights ready to ride.');
    expect(boss[2]!.title).toBe('A new boss is on its way');
  });

  it('works without knowing the boss, or a name for its place', () => {
    expect(planReminders(at(22, 22), { bosses: null, canRaid: false })[0]).toMatchObject({ title: 'A new boss is on its way', picture: 'boss' });
    const street = { ...bosses!, spot: { ...bosses!.spot!, name: null } };
    expect(planReminders(at(22, 22), { bosses: street, canRaid: false })[0]!.body).toContain('Catch it near you on Saturday');
  });

  it('takes turns between a chest and a lair in new words each time, and calls after two weeks away', () => {
    const walks = (canRaid: boolean, now: number) => planReminders(now, { bosses, canRaid }).filter((r) => r.opens === 'activity');
    const pictures = (canRaid: boolean) => walks(canRaid, at(22, 12)).map((r) => r.picture);
    expect(new Set(pictures(true))).toEqual(new Set(['chest', 'lair', 'castle']));
    expect(pictures(true)[2]).toBe('castle');
    expect(pictures(false)).toEqual(['chest', 'chest', 'castle']);
    // Six weeks of somebody who opens the app every Tuesday: never the same words twice.
    for (const [canRaid, kinds] of [[true, 6], [false, 3]] as const) {
      const said = Array.from({ length: kinds }, (_, i) => walks(canRaid, at(22, 12) + i * WEEK)[0]!.title);
      expect(new Set(said).size).toBe(kinds);
    }
  });

  it('stays short enough for a phone to show whole', () => {
    for (let i = 0; i < 8; i++) {
      for (const boss of ['brute', 'goblin', 'shaman', 'elder'] as const) {
        for (const r of planReminders(at(22, 12) + i * WEEK, { bosses: { ...bosses!, boss, opensAt: iso(at(26, 4) + i * WEEK) }, canRaid: i % 3 > 0 })) {
          expect(r.title.length).toBeLessThanOrEqual(42);
          expect(r.body.length).toBeLessThanOrEqual(110);
          expect(r.title + r.body).not.toMatch(/['"]/);
        }
      }
    }
  });

  it('gives a day the same id each time, so planning again replaces it', () => {
    const [a, b] = [planReminders(at(20, 12), facts), planReminders(at(21, 15), facts)];
    const thursday = (plan: typeof a) => plan.find((r) => r.at === at(24, 17, 30))?.id;
    expect(thursday(a)).toBe('reminder-boss-2026-12-24');
    expect(thursday(b)).toBe(thursday(a));
    expect(new Set(a.map((r) => r.id)).size).toBe(a.length);
  });
});
