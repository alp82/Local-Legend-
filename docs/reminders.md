# Reminders

Notifications that call a player back. **Never more than 2 a week.**

| When (the phone's own time) | What it says | A tap opens |
| --- | --- | --- |
| Monday, 17:30 | One week there's a chest to go for, the next the army wants to march on a lair. After two weeks away, that the kingdom is waiting | Activity, with detours and lairs |
| Thursday, 17:30 | Which boss is coming on Saturday, where, and the units to recruit against it | The boss's card |

Thursday is the only day that speaks of the next boss, here and in the app ([bosses](bosses.md)).

- **Not for somebody who has just played.** Thursday's is left out once the app
  has been opened that day, since the map says it too. Monday's is left out if
  the app was opened in the 20 hours before.
- **They stop after three weeks** without opening the app.
- **They start after the first steps** ([tutorial](tutorial.md)), once the player
  has land.
- **Lairs** come up only for players with units and a lair left to beat. Others
  get chests each week.
- With the app open, nothing pops up.

## What they say, and show

Each one makes somebody want to get up: something is happening, and here's what to
do about it. Every boss has its own words, chests and lairs have three texts each
that take turns, and all are in `reminderPlan.ts`. Titles stay within 42 characters
and texts within 110, so a phone shows them whole.

Each also has a painting (`assets/notifications/`, made by
`mobile/scripts/paint-notification-art.mjs`): the boss's face, a chest, a lair or
the castle. Android shows it beside the text; an iPhone shows it small, and large
when the notification is opened up. `mobile/src/lib/reminderArt.ts` copies it into a folder
of the app's own first, because Android reads the file only when it shows the
reminder. Without a picture, the reminder comes with its text.

## Turning them on and off

**Settings → Notifications → Reminders.** They're on for everybody who lets the
app show notifications.

- **Android** asks for that when the first walk starts, for the notification that
  shows a walk is being recorded. Reminders have a channel of their own in the
  phone's settings, so they can be turned off there without losing that one.
- **iPhones** aren't asked by then, so the map asks once, after the first steps,
  with a card of its own: "Want a heads-up?". The phone's own question only comes
  after a yes. After a no, the switch in Settings is the way back.

## How it works

The phone does all of it. There's no push server and nothing to set up at Apple
or Google.

- `mobile/src/lib/reminderPlan.ts` decides what to show and when. It's plain code
  with tests, one of which opens the app at every hour of two weeks and counts.
- `mobile/src/lib/reminders.ts` hands that plan to the phone with
  `expo-notifications`: permission, the switch, and taking back what's out of date.
- `mobile/src/hooks/use-reminders.ts` plans again whenever the app comes to the
  front, so the three weeks always count from the last visit, and opens the right
  thing after a tap.

Because the plan is made in advance, a reminder can't know what happened since:
the boss after next is "a new boss", without a name. On Android the phone
may show one a few minutes late to save battery.

`expo-notifications` is native code, so the first release with reminders needs a
new APK and a new TestFlight build ([deploy](deploy.md)). In `app.json`,
`enableRemoteNotifications` is off: the app needs no push permission from Apple.
Android's small white icon comes from `scripts/generate-notification-icon.mjs`.
