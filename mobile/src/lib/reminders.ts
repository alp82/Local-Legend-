// The phone's side of the reminders (docs/reminders.md): permission, the Settings switch, and
// handing lib/reminderPlan.ts's plan to the phone, which shows them on its own. Nothing is sent from
// a server. Planned again each time the app is opened, so they always count from the last visit.
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { Linking } from 'react-native';

import type { Dialog } from '@/components/dialog-card';

import { getKv, setKv } from './db';
import { reminderPicture } from './reminderArt';
import { planReminders, REMINDER_PREFIX, type ReminderFacts, type ReminderOpens } from './reminderPlan';

const CHANNEL = 'reminders';
/** '0' once switched off in the Settings. */
const KEY = 'reminders';
/** '1' once the map has asked about them. */
const ASKED_KEY = 'reminders_asked';

// With the app open, the map says the same things itself.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
});

/** What the plan goes by, once the map has it: not before the first steps are done. */
let facts: ReminderFacts | null = null;

// One change at a time: a plan and a switch-off that ran together could leave some behind.
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = turn.then(work, work);
  turn = mine.catch(() => {});
  return mine;
}

function isAllowed(p: Notifications.NotificationPermissionsStatus): boolean {
  return p.granted || p.ios?.status === IosAuthorizationStatus.PROVISIONAL;
}

/** `on`, `off` (the switch, or never allowed), or `blocked`: only the phone's settings can turn them on. */
export type ReminderState = 'on' | 'off' | 'blocked';

export async function reminderState(): Promise<ReminderState> {
  const p = await Notifications.getPermissionsAsync();
  if (isAllowed(p)) return getKv(KEY) === '0' ? 'off' : 'on';
  return p.canAskAgain ? 'off' : 'blocked';
}

/** Whether to ask on the map: once, and only somebody who hasn't said yes or no yet. */
export async function shouldAskReminders(): Promise<boolean> {
  if (getKv(ASKED_KEY) === '1' || getKv(KEY) === '0') return false;
  const p = await Notifications.getPermissionsAsync();
  return !isAllowed(p) && p.status === 'undetermined';
}

/** The map's question. */
export const ASK_REMINDERS: Dialog = {
  tone: 'gold',
  scene: 'boss',
  title: 'Want a heads-up?',
  body: 'On Thursday we’ll tell you which boss is coming. And when there’s loot to go for, you’ll hear about it.',
  note: 'At most 2 a week. You can turn them off in Settings.',
  confirm: {
    label: 'Remind me',
    run: async () => {
      await turnOnReminders();
      return null;
    },
  },
};

export function remindersAsked() {
  setKv(ASKED_KEY, '1');
}

/** Turns them on, asking the phone's permission if it's needed, or opening its settings. */
export async function turnOnReminders(): Promise<ReminderState> {
  setKv(KEY, null);
  remindersAsked();
  const before = await Notifications.getPermissionsAsync();
  if (!isAllowed(before)) {
    if (!before.canAskAgain) {
      await Linking.openSettings();
      return 'blocked';
    }
    // Android only asks once the app has a channel.
    await makeChannel();
    await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  }
  await syncReminders();
  return reminderState();
}

export async function turnOffReminders(): Promise<void> {
  setKv(KEY, '0');
  await cancelReminders();
}

/** Plans the next weeks again from now. `next`: what the map knows, when it does. */
export function syncReminders(next?: ReminderFacts): Promise<void> {
  if (next) facts = next;
  return inTurn(async () => {
    const known = facts;
    if ((await reminderState()) !== 'on') return clear();
    if (!known) return;
    await makeChannel();
    const plan = planReminders(Date.now(), known);
    // One planned before under the same id is replaced, so nothing's missing if this is cut short.
    for (const r of plan) {
      await Notifications.scheduleNotificationAsync({
        identifier: r.id,
        content: { title: r.title, body: r.body, data: { opens: r.opens }, image: await reminderPicture(r.picture) },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      });
    }
    await clear(new Set(plan.map((r) => r.id)));
  });
}

/** Takes back every reminder: switched off, or another player on this phone. */
export function cancelReminders(): Promise<void> {
  return inTurn(() => clear());
}

/** Takes back what was planned, but `keep`, and what's still showing from before. */
async function clear(keep?: ReadonlySet<string>) {
  const ours = (id: string) => id.startsWith(REMINDER_PREFIX);
  for (const { identifier } of await Notifications.getAllScheduledNotificationsAsync()) {
    if (ours(identifier) && !keep?.has(identifier)) await Notifications.cancelScheduledNotificationAsync(identifier);
  }
  for (const { request } of await Notifications.getPresentedNotificationsAsync()) {
    if (ours(request.identifier)) await Notifications.dismissNotificationAsync(request.identifier);
  }
}

async function makeChannel() {
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Reminders',
    description: 'The next boss on Thursday, and chests or lairs on Monday. At most 2 a week.',
    importance: AndroidImportance.DEFAULT,
  });
}

/** What a tapped notification opens, or null when it isn't one of these. */
export function reminderOpens(response: Notifications.NotificationResponse): ReminderOpens | null {
  const { identifier, content } = response.notification.request;
  if (!identifier.startsWith(REMINDER_PREFIX)) return null;
  return content.data?.opens === 'boss' ? 'boss' : 'activity';
}
