// When the phone reminds a player to come back, and with what (docs/reminders.md). Two fixed times
// a week, so there are never more than two: on Monday a chest or a lair to go for, and on Thursday
// who the weekend's boss is. Somebody who has just played isn't reminded, and after three weeks away
// the reminders stop. Pure, so it can be tested; lib/reminders.ts hands the plan to the phone.
import type { BossId, Bosses } from './bossApi';
import { SHOWN_BEFORE_MS } from './bosses';
import type { UnitId } from './rules.generated';
import { unitPlural } from './units';

/** Local times. `day`: 0 is Sunday. */
const BOSS_TIME = { day: 4, hour: 17, minute: 30 };
const WALK_TIME = { day: 1, hour: 17, minute: 30 };
const DAYS_AHEAD = 21;
/** From here on it's about the kingdom, not about today's chests. */
const AWAY_DAYS = 14;
/** Monday's is left out for somebody who opened the app this shortly before. */
const QUIET_MS = 20 * 3_600_000;
const WEEK_MS = 7 * 24 * 3_600_000;

/** What a tap on it opens on the map: the boss's card, or the activity bar with detours and lairs. */
export type ReminderOpens = 'boss' | 'activity';

/** The painting on it (lib/reminderArt.ts): the boss's face, all of them, or what the walk is for. */
export type ReminderPicture = BossId | 'boss' | 'chest' | 'lair' | 'castle';

export type Reminder = {
  /** The same for the same day, so planning again replaces it. */
  id: string;
  /** When, in ms. */
  at: number;
  opens: ReminderOpens;
  title: string;
  body: string;
  picture: ReminderPicture;
};

/** What the app knows when it plans. */
export type ReminderFacts = {
  bosses: Pick<Bosses, 'boss' | 'weakTo' | 'next' | 'nextWeakTo' | 'opensAt' | 'spot'> | null;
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
    // Opened on the Thursday itself: the map has shown them.
    const thursday = on(BOSS_TIME);
    if (thursday.getDay() === BOSS_TIME.day && ahead > 0) plan.push(bossReminder(thursday, facts));
    const monday = on(WALK_TIME);
    if (monday.getDay() === WALK_TIME.day && monday.getTime() - now > QUIET_MS) plan.push(walkReminder(monday, facts, ahead));
  }
  return plan;
}

type Words = { title: string; body: string };

/** What each boss is up to. `where` is "at Old Port" or "near you", `units` the ones it's weak to. */
const BOSS_WORDS: Record<BossId, (where: string, units: string) => Words> = {
  brute: (where, units) => ({
    title: 'The Rhino Brute is charging your way',
    body: `It’ll be ${where} on Saturday. Recruit ${units}, then walk out and stop it.`,
  }),
  goblin: (where, units) => ({
    title: 'The Goblin Trickster is up to something',
    body: `Catch it ${where} on Saturday. ${units} make it pay, so recruit some today.`,
  }),
  shaman: (where, units) => ({
    title: 'A storm is coming, and it’s laughing',
    body: `The Storm Shaman strikes ${where} on Saturday. Get your ${units} ready to ride.`,
  }),
  elder: (where, units) => ({
    title: 'The ground is shaking',
    body: `The Stone Elder wakes ${where} on Saturday. Bring ${units} and break it.`,
  }),
};
const ANY_BOSS: Words = { title: 'A new boss is on its way', body: 'See who’s coming and where, and get your army ready for Saturday.' };

const CHEST_WORDS: Words[] = [
  { title: 'Something’s glinting in the grass', body: 'There’s a chest a short walk from your castle. Lace up and crack it open.' },
  { title: 'A chest with your name on it', body: 'Take a small detour today, open it and keep everything inside.' },
  { title: 'Loot won’t walk to you', body: 'Today’s chests are out there waiting. Go and get one.' },
];
const LAIR_WORDS: Words[] = [
  { title: 'Your army is itching for a fight', body: 'There’s a lair full of loot in the Mist. Say the word and they’ll march.' },
  { title: 'Red eyes in the Mist', body: 'Monsters have settled near your land. Send your army in and take their loot.' },
  { title: 'The war drums are beating', body: 'Your units stand ready, Ruler. Pick a lair and send them in.' },
];
const AWAY_WORDS: Words = { title: 'Your kingdom is waiting for its Ruler', body: 'The Mist is creeping closer. One walk today pushes it back.' };

function bossReminder(at: Date, { bosses }: ReminderFacts): Reminder {
  const t = at.getTime();
  /** Whether it's for the weekend this many weeks after the one the server told of. */
  const isFor = (weeks: number) => {
    const opens = bosses ? Date.parse(bosses.opensAt) + weeks * WEEK_MS : 0;
    return t < opens && t >= opens - SHOWN_BEFORE_MS;
  };
  const [boss, weakTo]: [BossId, UnitId] | [null, null] =
    bosses && isFor(0) ? [bosses.boss, bosses.weakTo] : bosses && isFor(1) ? [bosses.next, bosses.nextWeakTo] : [null, null];
  const place = isFor(0) ? bosses?.spot?.name : null;
  return {
    id: `${REMINDER_PREFIX}boss-${dayKey(at)}`,
    at: t,
    opens: 'boss',
    picture: boss ?? 'boss',
    ...(boss ? BOSS_WORDS[boss](place ? `at ${place}` : 'near you', unitPlural(weakTo)) : ANY_BOSS),
  };
}

function walkReminder(at: Date, { canRaid }: ReminderFacts, ahead: number): Reminder {
  // A chest one week, a lair the next, in other words each time.
  const week = Math.floor(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) / WEEK_MS);
  const away = ahead >= AWAY_DAYS;
  const lair = canRaid && week % 2 === 1;
  const lines = lair ? LAIR_WORDS : CHEST_WORDS;
  return {
    id: `${REMINDER_PREFIX}walk-${dayKey(at)}`,
    at: at.getTime(),
    opens: 'activity',
    picture: away ? 'castle' : lair ? 'lair' : 'chest',
    ...(away ? AWAY_WORDS : lines[Math.floor(canRaid ? week / 2 : week) % lines.length]!),
  };
}

function dayKey(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
