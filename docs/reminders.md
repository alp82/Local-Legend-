# Reminders

Notifications that call a player back. **Never more than 2 a week.**

| When (the phone's own time) | What it says | A tap opens |
| --- | --- | --- |
| Saturday, 10:00 | The weekend boss is here, by name, and where | The boss's card |
| Wednesday, 17:30 | One week there are chests to find, the next the army is ready for a lair | Activity, with detours and lairs |

- **Not for somebody who has just played.** Saturday's is left out once the app
  has been opened that day, since the map says it too. Wednesday's is left out if
  the app was opened in the 20 hours before.
- **They stop after three weeks** without opening the app.
- **They start after the first steps** ([tutorial](tutorial.md)), once the player
  has land.
- **Lairs** come up only for players with units and a lair left to beat. Others
  get chests each week.
- With the app open, nothing pops up.

## Turning them on and off

**Settings → Notifications → Reminders.** They're on for everybody who lets the
app show notifications.

- **Android** asks for that when the first walk starts, for the notification that
  shows a walk is being recorded. Reminders have a channel of their own in the
  phone's settings, so they can be turned off there without losing that one.
- **iPhones** aren't asked by then, so the map asks once, after the first steps,
  with a card of its own: "Want a reminder?". The phone's own question only comes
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
the boss after next is "the weekend boss", without a name. On Android the phone
may show one a few minutes late to save battery.

`expo-notifications` is native code, so the first release with reminders needs a
new APK and a new TestFlight build ([deploy](deploy.md)). In `app.json`,
`enableRemoteNotifications` is off: the app needs no push permission from Apple.
Android's small white icon comes from `scripts/generate-notification-icon.mjs`.
