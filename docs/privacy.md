# Local Legend privacy policy

**Last updated:** 22 December 2026

Local Legend is a walking game by Alper Ortac. This page describes what the
app records, why, and how to ask for it to be deleted. It applies to the iOS
and Android apps, including TestFlight builds.

Contact: [alportac@gmail.com](mailto:alportac@gmail.com)

## Who the developer is

Alper Ortac (individual), operating Local Legend. The game server runs on
Supabase. There is no separate company and no third-party analytics SDK.

## What the app records

The app creates an **anonymous player account** on first launch. You do not
enter an email or password to play. The account is a random identifier
that stays on the device so your land, walks, and kingdom persist.

If you choose to sign in, under Settings, the app also stores your **email
address** on that account. It is used to send you the codes you sign in with,
so you can open your kingdom on another phone. It is never shown to other
players, and never used for advertising or newsletters.

When **walk tracking** is on, the app records **precise location**, including
while the phone is locked, and sends those points to the game server. The
server uses them to:

- credit the land you walked through (claimed cells)
- measure distance on foot
- offer and collect detours
- keep a short GPS track so walks can be diagnosed (`walk_points`)

Location is used only for gameplay. It is never sold, and it is never used
for advertising.

The app also stores **game progress** on the same account: claimed land,
buildings, units, resources, friends you choose to add, and similar kingdom
state. If you have friends, or open the Friends screen, it also keeps one picture
of your kingdom a day, the one friends see (described below), and the invite
picture made from it. Each picture replaces the one before.

**Analytics events** (app opens, walk batch counts, buildings, recruits,
detours, weekly surge results, boss fights) live in the same database. Those events hold
counts, ids, and labels. They do not hold GPS coordinates, cell ids, or
place names.

## When location is recorded

Location is recorded only after you allow it, and only while walk tracking
is on. You start and stop tracking from Activity in the app. Background
location lets a walk keep counting with the phone in your pocket.

The map also uses your position to show where you are. That on-screen
position is distinct from a recorded walk.

Without a recorded walk, the app sends the server one position at a time, to
find what's near you: today's detours, the weekend boss's place and, until
you have land, your first mines and the streets to paint on your map. When you
tap Fight on a weekend boss, it sends your position once, to check you're near it. If you don't allow location, the
app sends the place you pick on the map instead. You can play without allowing
location at all; only recording walks needs it.

## Reminders

If you allow notifications, the app plans up to two reminders a week. They are
made and kept on your phone. Nothing about them is sent to us or to a
notification service, and you can turn them off in Settings.

## How long data is kept

- Claimed land and kingdom state last as long as the account.
- Accepted GPS points for a walk are stored as `walk_points` during the
  current test phase so tracking quality can be checked. Points older than
  30 days are purged.
- Analytics events last as long as the account.

Deleting the account deletes the player row and cascaded game data, including
walks, land, analytics events, and friends ties. Your invite picture is deleted
too.

## Who can see it

- **You**, through the app, for your own land and kingdom.
- **Friends you add.** Nobody is your friend until one of you accepts the
  other's invite. Friends see your Ruler's name and hero, the color and
  emblem you picked, your Ruler and Keep
  levels, how much land you have, and a rough outline of that land with a castle
  in the middle of its biggest area. It is updated once a day. They do not see
  your home, your walks, or where you are. The outline can still show which part
  of town you walk in. You can hide your kingdom from all friends in Settings, or
  remove a friend under Friends, at any time.
- **Anyone who has your invite code** can see your Ruler's name. You can replace
  the code under Friends.
- **Anyone you send your invite picture to**, and anyone they pass it on to. It
  shows your Ruler's name and hero, your levels, how much land you have, the
  rough shape of that land, and your invite code. It has no streets, place names
  or coordinates. The app shows you the picture before you send it, and you can
  send an invite without it. A picture you have already sent can't be taken back.
- **The developer**, to operate the game, fix tracking, and read aggregate
  beta metrics.
- **Apple**, for TestFlight and App Store review, on the terms of those
  services.
- **Supabase**, as the host of the database, on their terms.
- **The email service that delivers sign-in codes**, if you sign in. It gets
  your email address and the code.

Map tiles come from OpenFreeMap / OpenStreetMap. The tile provider sees the
map requests the app makes, not your account.

Expo delivers over-the-air JavaScript updates to the installed app. Expo
sees update checks from the device, not your walks.

## Children

Local Legend is for testers and players 13 and older. It does not knowingly
collect personal information from children.

## Your requests

Email [alportac@gmail.com](mailto:alportac@gmail.com) to:

- ask what we hold for your account
- ask for the account and its data to be deleted
- ask a question about this policy

Say you are writing about Local Legend, and include the player name shown in
the app if you have one. Deletion is done by hand during the beta.

## Changes

This page will be updated when the data we record changes. The date at the
top is the latest revision.
