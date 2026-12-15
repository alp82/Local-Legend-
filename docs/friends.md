# Friends' kingdoms: implementation plan

A player shares an invite link. A friend who opens it sees the player's
kingdom on their own map, in a different color, and the player sees theirs.
What friends see is a snapshot taken once a day.

The feature also spreads the word: the invite link brings new players to the
app.

Everything runs on the existing Supabase project. No new server is needed.

## What a friend sees

- **The outline of your land**, as of the start of today's game day
  (4 a.m. in your time zone). Your walks since then show up tomorrow.
- **A castle in the middle of your biggest area**, not on your real home. It
  sits at the center of the largest circle that fits inside your largest
  piece of land (`ST_MaximumInscribedCircle`), so it is always inside the
  land, even when the shape is long or bent.
- **A small card** when they tap the castle: your Ruler name, Ruler level,
  Keep level, land area, and the date of the snapshot.

What a friend never sees: your real home cell, your walks and tracks, your
resources, army or buildings beyond the Keep level, and anything newer than
today's snapshot.

### Privacy, honestly

Moving the castle doesn't hide much on its own. Most players' biggest area
grows around their home, because the first walks start there. So the outline
still shows a friend roughly which neighborhood you live in. To keep that
fair:

- **Friendships go both ways.** You see each other's kingdoms, or neither.
- **Either player can end a friendship** at any time. It ends for both at
  once, and the snapshots stop being readable right away.
- **The outline is blurred.** Snapshots are simplified with about a 20 m
  tolerance, so single streets and exact paths don't show. The player's own
  map stays exact.
- **No holes around home.** Cutting the home clearing out of the outline
  would point straight at it, so the outline is shared as it is, blurred.
- **A "Hide my kingdom" switch** stops sharing your snapshot with every
  friend without removing them.

The invite screen says this in one line before you share: "Friends see the
outline of your land, updated once a day."

## The kingdom card

An invite is easier to say yes to with a picture. The kingdom card is that
picture: the player's kingdom drawn so it shows off the kingdom without
giving away where it is.

- **What's on it:** the outline of the player's land in ink on parchment,
  filled in their gold, with the castle in the middle of their biggest area.
  Below it: the Ruler name, Ruler level, Keep level, land area, and "Join my
  kingdom" with the invite code in large letters.
- **What's not on it:** no streets, no village or place names, no painted map,
  no scale bar, no coordinates. A shape alone can't be found on a map, so the
  card can travel further than a friend's map does.
- **Where it's used:**
  - **Shared from the phone** with the invite (step 6). Android can't send text
    along with a shared image, which is why the code is printed on the card.
  - **As the preview under an invite link** in chat apps (step 7).
- **Made on the server, once a day.** The outline and castle come from
  the daily snapshot (`kingdom_snapshots`, step 2), so the card shows exactly
  what friends see, blurred the same way. PostGIS turns the outline into SVG
  (`ST_AsSVG`). A new Edge Function, `kingdom-card`, fills it into an SVG
  template and turns that into a 1200 × 630 PNG, the size chat apps use for
  link previews. It does that with resvg compiled to WebAssembly.
- **Stored in Storage**, in a public `kingdom-cards` bucket, as
  `<invite code>/<game day>.png`. The function renders a card the first time
  it's asked for that day and serves the stored one after that. Resetting the
  invite code retires the old cards with it.
- **"Hide my kingdom" applies here too:** with it on, the card shows the
  Ruler name and the invite but no shape.
- **Later:** the Legend map painter could paint a fancier card in the map's
  own style, once the plain version works.

## Data model

New migration, `supabase/migrations/*_friends.sql`, with tests in
`supabase/tests/friends_test.sql`.

### `public.friend_invites`

One standing invite code per player.

| Column | Notes |
| --- | --- |
| `user_id` | Primary key, the code's owner. |
| `code` | 8 characters from an unambiguous alphabet (no 0/O, 1/I/L). Unique. |
| `created_at` | |

- A player can reset their code. Old links stop working, but existing
  friends stay.
- The code is created the first time the player opens the invite screen.

### `public.friendships`

| Column | Notes |
| --- | --- |
| `user_a`, `user_b` | The two players, stored with `user_a < user_b` so each pair has one row. |
| `created_at` | |

- Primary key `(user_a, user_b)`, with a check that they differ.
- No row-level read access. The app reads friends only through the functions
  below.
- A player can have at most 50 friends, to keep the map and the payload small.

### `public.kingdom_snapshots`

One row per player, overwritten each game day.

| Column | Notes |
| --- | --- |
| `user_id` | Primary key. |
| `game_day` | The game day the snapshot was taken for. |
| `outline` | GeoJSON FeatureCollection in WGS84, simplified about 20 m. |
| `castle` | GeoJSON Point: the center of the biggest area. |
| `area_m2`, `keep_level`, `ruler_level` | For the castle card. |
| `taken_at` | |

- No row-level read access, same as `friendships`.
- `private.take_snapshot(user_id)` builds the row. It uses the same cell
  merging as `get_territory()`, then `ST_SimplifyPreserveTopology` with the
  larger tolerance, and `ST_MaximumInscribedCircle` on the largest polygon for
  the castle. Move the merge query into a shared private function so the two
  can't drift apart.
- `public.player_state` gets a `share_kingdom boolean not null default true`
  column for the "Hide my kingdom" switch.

## Server functions

All `security definer`, `search_path = ''`, like the existing ones.

| Function | What it does |
| --- | --- |
| `get_invite()` | Returns the caller's code, creating it if needed. |
| `reset_invite()` | Gives the caller a new code. |
| `peek_invite(p_code)` | Whose code it is, for the screen a shared link opens: `{found: false}` or `{found: true, name, own, alreadyFriends}`. |
| `accept_invite(p_code)` | Makes the caller and the code's owner friends: `{ok: true, duplicate, friend: {id, name, since}}`, or `{ok: false, reason}` with `unknown_code`, `own_code`, `too_many_friends` or `inviter_full`. Accepting a friend's code again returns `duplicate: true`, so a retry is safe. From step 2, it also takes a snapshot for both players if they don't have one yet, so the new friend appears at once instead of tomorrow. |
| `get_friends()` | The caller's friends, oldest friendship first (the order map colors follow): `{friends: [{id, name, since}], max}`. Step 2 adds whether each one shares a snapshot. |
| `remove_friend(p_friend)` | Ends the friendship for both players: `{ok: true, removed}`. |

Codes ignore case, spaces and dashes when typed. A player without a
Ruler name comes back with `name: null`; the app shows a stand-in.

Status: the friend functions above are in
`supabase/migrations/20261220090000_friends.sql` (step 1). The snapshot ones
below come in step 2.
| `get_friends_map()` | Every friend's snapshot whose owner has `share_kingdom` on: id, name, color index, outline, castle, card fields, game day. |
| `set_share_kingdom(p_on)` | The "Hide my kingdom" switch. |

**The daily snapshot:** a pg_cron job every 15 minutes
(`cron.schedule('kingdom-snapshots', ...)`, like `mist-surge` and
`detour-offers`) snapshots every player who has at least one friend and
whose snapshot is older than their current game day (`private.game_day` with
their stored time zone). Players without friends cost nothing.

**Color index:** a friend's color comes from their position in the
caller's friends list, sorted by when the friendship started. So colors stay
stable, and two friends don't share a color until there are more friends than
colors.

## App

### Invite and share

- **Where:** a "Friends" section on the Ruler screen
  (`mobile/src/app/ruler.tsx`), with an "Invite a friend" button.
- **Sharing:** React Native's built-in `Share.share()` opens the phone's share
  sheet. The message carries the code, so it works even where the link
  doesn't:
  > Join my kingdom in Local Legend! My code: K7QM4XRP
  > locallegend://friend/K7QM4XRP
- **Opening the link:** the app's scheme is already `locallegend`
  (`mobile/app.json`). Add an Expo Router route `mobile/src/app/friend/[code].tsx`.
  It shows the inviter's name and a "Become friends" button that calls
  `accept_invite`. It doesn't accept on its own, so a link opened by accident
  does nothing.
- **Typing a code:** an "Enter a friend's code" field in the Friends section,
  for when the link doesn't open the app.
- **Sharing the card** (step 6): "Invite a friend" downloads today's kingdom
  card and shares it as an image. `Share.share()` can't share files on Android,
  so this needs `expo-sharing` or a library that sends an image and text
  together. Either one is native code, so it needs a new app build
  ([test-distribution.md](test-distribution.md)). The invite screen shows the
  card before it's sent.

New file: `mobile/src/lib/friendsApi.ts`, the contract for the functions
above, in the style of `kingdomApi.ts`.

### Friends list

In the same Friends section: each friend's name, their color, "friends
since", and a "Remove" action with a confirmation. Below it, the "Hide my
kingdom" switch and "Reset my invite code".

### On the map

- A new `FriendsLayer` in `mobile/src/components/map-layers.tsx`, drawn just
  above the player's own territory border, so it shows over the Mist.
  It doesn't clear the Mist: friends' land is drawn as an outline over it,
  and what lies underneath stays hidden until you walk there.
- Each friend's land: a light fill in their color (about 15% opacity) and a
  dashed border in the same color, so it can't be mistaken for your own gold
  border.
- Each friend's castle: the existing castle icon with a banner in their color,
  using the same zoom scaling as your own castle. Tapping it opens the card.
- A friends palette of 8 colors in `map-layers.tsx` that keeps clear of the
  gold border (`#F4C55A`), the Mist (`#282462`) and the parchment (`#eadcb4`).
- Load `get_friends_map()` when the map opens and when the app comes back to
  the front, at most once an hour. The data changes once a day, so a cached
  copy is fine offline.
- A toggle in the map's layer controls to hide friends' kingdoms.

### Analytics

Add to `docs/analytics.md` and `analyticsApi.ts`: `invite_shared`,
`invite_opened`, `invite_accepted`, `friend_removed`, `friend_castle_tapped`,
and `invite_shared` with `card: true` once the card is shared.
`invite_accepted` with the inviter's id tells you how many players arrive
through invites.

## Steps

1. **Friendships on the server** (done). Migration with `friend_invites`,
   `friendships`, the invite and friend functions, and SQL tests: accepting
   twice, your own code, unknown code, full list, removal from either side.
2. **Snapshots on the server.** `kingdom_snapshots`, `take_snapshot`, the
   cron job, `get_friends_map`, and `share_kingdom`. Tests: a non-friend can't
   read a snapshot, a removed friend can't either, the castle is always
   inside the outline, and the job runs once per game day per player.
3. **Invite and accept in the app.** `friendsApi.ts`, the Friends section,
   the share sheet, the `friend/[code]` route, and entering a code by hand.
   Check: two phones (or a phone and a debug account) become friends from a
   shared link.
4. **Friends on the map.** `FriendsLayer`, the castle with the friend's
   banner, the card, and the layer toggle. Check: a friend's land shows in
   their color, and a walk shows up for them the next game day, not before.
5. **Friends list management.** Remove, "Hide my kingdom", reset code.
   Check: removing a friend takes their land off both maps on the next load.
6. **The kingdom card.** The `kingdom-card` Edge Function and the
   `kingdom-cards` bucket on the server. In the app, the card preview and
   sharing it as an image, in a new app build. Check: the card's shape
   matches the friend's view of the kingdom, it has no street or place names,
   a second request the same day serves the stored card, and "Hide my
   kingdom" leaves the shape off.
7. **Links with previews, for people without the app** (later, once the app
   is in the stores). A `locallegend://` link only works when the app is
   installed, and chat apps show no preview for it. Add a web page at a
   domain you own, such as `https://locallegend.app/friend/K7QM4XRP`:
   - It opens the app when it's installed (Android App Links and iOS
     Universal Links), and sends people to the store otherwise.
   - Its Open Graph tags (`og:title`, `og:description`, `og:image` pointing
     at the kingdom card) make chat apps show the card and "Join my kingdom
     in Local Legend" under the link.
   - Chat apps read those tags without running scripts, so each invite's page
     has to be built on the server. A static host can't do that. A small
     function on Cloudflare Workers or Netlify Functions can, with free
     plans that cover this. Supabase Edge Functions can't serve web pages on
     Supabase's own domain, but they can serve the card image.
   - Until then, testers get the code in the message and on the card.

## Risks and open questions

- **Accounts can be lost.** Players are anonymous Supabase users. A reinstall
  or a new phone starts a new account, and its friendships are gone. Linking
  an email or Google account is a separate feature, but it becomes more
  important once friends exist.
- **Big kingdoms.** A 50 km² kingdom's outline is a large GeoJSON. The 20 m
  simplification shrinks it a lot. Measure the payload with the fake realm
  (`fakeTerritory.ts`) before step 4, and cap the vertex count per friend if
  needed.
- **Cards reach strangers.** A link preview shows to everyone in a group
  chat, and to anyone the link is forwarded to. That's why the card has no
  map under the shape. A very distinctive shape could still be recognized by
  someone who knows the area well. The invite screen says what the card
  shows before it's sent.
- **Card rendering cost.** One card a day per player who shares, made only
  when asked for. Check resvg's time and memory per card in the Edge Function
  before step 6 ships.
- **Friends far away.** A friend in another city is off-screen. Later, the
  card list could offer "fly to their castle".
- **Painted map.** The Legend map renderer paints only the player's own
  land. Friends' land stays an outline over the painting for now.
