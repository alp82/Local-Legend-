// When the phone reminds a player to come back, and with what (docs/reminders.md). Two fixed times
// a week, so there are never more than two: Saturday morning the weekend boss, Wednesday evening a
// chest or a lair. Somebody who has just played isn't reminded, and after three weeks away the
// reminders stop. Pure, so it can be tested; lib/reminders.ts hands the plan to the phone.
import type { Bosses } from './bossApi';
import { BOSSES } from './bosses';

/** Local times. `day`: 0 is Sunday. */
const BOSS_TIME = { day: 6, hour: 10, minute: 0 };
const WALK_TIME = { day: 3, hour: 17, minute: 30 };
const DAYS_AHEAD = 21;
/** Wednesday's is left out for somebody who opened the app this shortly before. */
const QUIET_MS = 20 * 3_600_000;
const WEEK_MS = 7 * 24 * 3_600_000;

/** What a tap on it opens on the map: the boss's card, or the activity bar with detours and lairs. */
export type ReminderOpens = 'boss' | 'activity';

export type Reminder = {
  /** The same for the same day, so planning again replaces it. */
  id: string;
  /** When, in ms. */
  at: number;
  opens: ReminderOpens;
  title: string;
  body: string;
};

/** What the app knows when it plans. */
export type ReminderFacts = {
  bosses: Pick<Bosses, 'boss' | 'next' | 'opensAt' | 'closesAt' | 'spot'> | null;
  /** They have units, and a lair to send them to. */
  canRaid: boolean;
};

export const REMINDER_PREFIX = 'reminder-';

/** The reminders for the next three weeks, for somebody with the app open `now`. */
export function planReminders(now: number, facts: ReminderFacts): Reminder[] {
  const plan: Reminder[] = [];
  const today = new Date(now);
  for (let ahead = 0; ahead < DAYS_AHEAD; ahead++) {
    const on = (t: { hour: number; minute: number }) =>
      new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead, t.hour, t.minute);
    // Opened on the Saturday itself: they've been told in the app.
    const saturday = on(BOSS_TIME);
    if (saturday.getDay() === BOSS_TIME.day && ahead > 0) plan.push(bossReminder(saturday, facts));
    const wednesday = on(WALK_TIME);
    if (wednesday.getDay() === WALK_TIME.day && wednesday.getTime() - now > QUIET_MS) plan.push(walkReminder(wednesday, facts));
  }
  return plan;
}

function bossReminder(at: Date, { bosses }: ReminderFacts): Reminder {
  const t = at.getTime();
  /** The weekend this many weeks after the one the server told of. */
  const inWeekend = (weeks: number) =>
    !!bosses && t >= Date.parse(bosses.opensAt) + weeks * WEEK_MS && t < Date.parse(bosses.closesAt) + weeks * WEEK_MS;
  const boss = bosses && (inWeekend(0) ? bosses.boss : inWeekend(1) ? bosses.next : null);
  const place = inWeekend(0) ? bosses?.spot?.name : null;
  return {
    id: `${REMINDER_PREFIX}boss-${dayKey(at)}`,
    at: t,
    opens: 'boss',
    title: boss ? `The ${BOSSES[boss].name} is here` : 'The weekend boss is here',
    body: `${place ? `Find it at ${place}` : 'Fight it'} before Sunday night, and win a piece of its artifact.`,
  };
}

function walkReminder(at: Date, { canRaid }: ReminderFacts): Reminder {
  // A chest one week, a lair the next.
  const week = Math.floor(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) / WEEK_MS);
  const lair = canRaid && week % 2 === 1;
  return {
    id: `${REMINDER_PREFIX}walk-${dayKey(at)}`,
    at: at.getTime(),
    opens: 'activity',
    title: lair ? 'Your army is ready' : 'There are chests to find today',
    body: lair ? 'Send it to a lair in the Mist to bring back loot.' : 'Take a short detour on your next walk and open one.',
  };
}

function dayKey(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
