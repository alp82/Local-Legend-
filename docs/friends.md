# Friends' kingdoms

A player shares an invite link. A friend who opens it sees the player's
kingdom on their own map, in a different color, and the player sees theirs.
What friends see is a snapshot taken once a day.

The feature also spreads the word: the invite link brings new players to the
app.

Everything runs on the existing Supabase project. No new server is needed.

**Built:** steps 1 to 6 below: inviting with a picture of your kingdom, becoming
friends, friends' kingdoms on the map, removing a friend, hiding the kingdom and
a new code. **Still a plan:** links with a preview and a page for people without
the app (step 7).

## What a friend sees

- **The outline of your land**, as of the start of today's game day
  (4 a.m. in your time zone). Your walks since then show up tomorrow.
- **A castle in the middle of your biggest area**, not on your real home. It
  sits at the center of the largest circle that fits inside your largest
  piece of land (`ST_MaximumInscribedCircle`), so it is always inside the
  land, even when the shape is long or bent.
- **Your color and your banner**, as you picked them in
  [My look](my-look.md). A friend with the same color sees yours in another one.
- **A small card** when they tap the castle: your Ruler name, Ruler level,
  Keep level, land area, and the date of the snapshot. The friends list also
  shows your hero.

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
- **The outline is blurred.** Gaps narrower than about 60 m are filled and
  corners cut to about 20 m, so single streets and exact paths don't show. The
  player's own map stays exact.
- **No holes around home.** Cutting the home clearing out of the outline
  would point straight at it, so the outline is shared as it is, blurred.
- **A "Show my kingdom to friends" switch** in Settings, on until you turn it off, stops
  sharing your snapshot with every friend without removing them.

The app says this twice: on the Friends screen under "What friends see", and on
the card that asks before two players become friends.

## The kingdom card

An invite is easier to say yes to with a picture. The kingdom card is that
picture: the player's kingdom drawn so it shows off the kingdom without
giving away where it is.

- **What's on it:** the shape of the player's land in gold with an inked coast
  on parchment, and the castle in the middle of their biggest area. Next to it:
  the app's icon and name, the Ruler's name and hero, land area, Ruler and Keep
  level, and "Join my kingdom" with the invite code in large letters.
- **What's not on it:** no streets, no village or place names, no painted map,
  no scale bar, no coordinates. A shape alone can't be found on a map, so the
  card can travel further than a friend's map does. Areas far from the biggest
  one, like a walk on holiday, are left off.
- **Where it's used:** sent with the invite, and shown on the Friends screen
  before it's sent. Later also as the preview under an invite link (step 7).
- **Made on the server.** `public.get_kingdom_card()` returns what goes on it:
  the daily snapshot, so exactly what friends see, blurred the same way, with the
  player's name and code. It takes today's snapshot if there is none, because an
  invite is often sent before the first friend. The Edge Function `kingdom-card`
  lays it out as SVG (`card.ts`) and turns that into a 1200 × 630 PNG with resvg,
  compiled to WebAssembly (`render.ts`).
- **Only the player gets it.** The function answers the signed-in player with
  their own card and nobody else's. Whom they send it to is up to them.
- **Kept in a private bucket**, `kingdom-cards`, as `<player>/<what's on it>.png`,
  where the file's name is a fingerprint of everything on the card. The app gets a
  link that works for an hour. The same card is never drawn twice, at most one a
  day changes with the land, and a new code, name or design makes a new one and
  deletes the old.
- **A hidden kingdom** leaves the card with the Ruler's name and the invite, and
  a castle that's the same for everyone.
- **Names** are drawn in Lora, which has Latin and Cyrillic letters. Emoji and
  other letters are left out; a name with none left becomes "A new Ruler".
- **The art, the font and resvg** are packed into `assets.generated.ts`, because a
  function deploys only the code it imports. After changing the castles, the icon
  or a version, run `node scripts/generate-kingdom-card.mjs` in `mobile/`, and
  raise `DESIGN` in `card.ts` so stored cards are drawn again.
- **Later:** the Legend map painter could paint a fancier card in the map's
  own style.

## Data model

In `supabase/migrations/20261220090000_friends.sql`,
`20261224090000_friend_kingdoms.sql` and `20261225090000_kingdom_card.sql`, with
tests in `supabase/tests/friends_test.sql`, `friend_kingdoms_test.sql` and
`kingdom_card_test.sql`.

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

One row per player who has a friend, overwritten each game day.

| Column | Notes |
| --- | --- |
| `user_id` | Primary key. |
| `game_day` | The game day the snapshot was taken for. |
| `outline` | GeoJSON FeatureCollection in WGS84, blurred. |
| `castle` | `[lng, lat]`: the center of the biggest area. Null without land. |
| `area_m2`, `hero`, `ruler_level`, `keep_level` | For the list and the castle's card. |
| `taken_at` | |

- No row-level read access, same as `friendships`.
- `private.take_snapshot(user_id)` builds the row. The land comes from
  `private.land_polygons`, which `get_territory()` uses too, so the two can't
  drift apart. How much it blurs is in `private.friend_map_rules()`.

### `public.friend_settings`

`share_kingdom` per player, for the switch. A player without a row shares.

## Server functions

All `security definer`, `search_path = ''`, like the existing ones.

| Function | What it does |
| --- | --- |
| `get_invite()` | Returns the caller's code, creating it if needed. |
| `reset_invite()` | Gives the caller a new code. |
| `peek_invite(p_code)` | Whose code it is, for the screen a shared link opens: `{found: false}` or `{found: true, name, own, alreadyFriends}`. |
| `accept_invite(p_code)` | Makes the caller and the code's owner friends: `{ok: true, duplicate, friend: {id, name, since}}`, or `{ok: false, reason}` with `unknown_code`, `own_code`, `too_many_friends` or `inviter_full`. Accepting a friend's code again returns `duplicate: true`, so a retry is safe. It also takes both players' snapshots if today's are missing, so the new friend appears at once instead of tomorrow. |
| `get_friends()` | The caller's friends, oldest friendship first (the order map colors follow), each with today's snapshot: `{friends: [{id, name, since, color, hidden, kingdom}], max, shareKingdom}`. `kingdom` is null when it's hidden or not taken yet. |
| `remove_friend(p_friend)` | Ends the friendship for both players: `{ok: true, removed}`. |
| `set_share_kingdom(p_on)` | The "Show my kingdom to friends" switch: `{shareKingdom}`. |

Codes ignore case, spaces and dashes when typed. A player without a
Ruler name comes back with `name: null`; the app shows a stand-in.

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

### The Friends screen

`mobile/src/app/friends.tsx`, opened from the round button on the map and from
the Ruler screen. The words and the map's shapes are in `mobile/src/lib/friends.ts`,
the server contract in `friendsApi.ts`, and one shared copy of the friends in
`mobile/src/hooks/use-friends.ts`.

- **Your invite**: the kingdom card, the code, and "Invite a friend", which opens
  the phone's share sheet with the card and a message. The message says what the
  game is, carries the link and the code, and says where to get the app. "Send
  without the picture" is there for apps that drop the text when a picture comes
  with it. If the card can't be made, the invite goes as text.
- **"Got a friend's code?"** takes the code however it's typed, or a pasted link
  or message.
- **The friends**, each with their hero ringed in their map color, their levels
  and land, "See on the map" and "Remove".
- **What friends see**, the switch, and "Make a new code".

**The link** is `https://<project>.supabase.co/functions/v1/friend/<code>`. Chat
apps only make `https` links tappable, so the Edge Function
`supabase/functions/friend` sends the phone on to
`locallegend://friend/<code>`. The route `mobile/src/app/friend/[code].tsx`
opens the Friends screen with that invite's card: whose it is, what friends see,
and "Become friends". Opening a link never makes anyone friends on its own.
Without the app installed, the link leads nowhere, which is why the message has
the code and where to get the app.

**Sending the picture** (`mobile/src/lib/shareInvite.ts`): the card is saved on the
phone first (`mobile/src/hooks/use-kingdom-card.ts`). On the iPhone, React
Native's `Share.share()` takes a picture and a message. On Android it only takes
text, and `expo-sharing` only a file, so the small native module
`mobile/modules/share-picture` sends both. It's Android code, so it only changes
the Android build. After a new code, or when the kingdom is hidden or shown, the
old picture is gone at once, before the new one is there.

### On the map

- `FriendsLayer` in `mobile/src/components/map-layers.tsx` draws just above the
  player's own territory, over the Mist. It doesn't clear the Mist: what lies
  underneath stays hidden until you walk there.
- Each friend's land is a light wash in their color with a dashed border, so it
  can't be mistaken for your own gold border.
- Each friend's castle is the Keep's painting for their level on a disc of their
  color, with their name. Tapping it opens the card
  (`mobile/src/components/friend-card.tsx`). Taps on their land go to whatever
  is on it.
- The 8 colors (`FRIEND_COLORS` in `friends.ts`) keep clear of the gold border,
  the Mist and the parchment.
- The friends load on first use, when the Friends screen opens, and when the app
  comes back after more than an hour.
- Not built: a switch on the map to hide friends' kingdoms.

### Analytics

Not built yet. Add to `docs/analytics.md` and `analyticsApi.ts`: `invite_shared`,
`invite_opened`, `invite_accepted`, `friend_removed`, `friend_castle_tapped`,
and `invite_shared` with `card: true` once the card is shared.
`invite_accepted` with the inviter's id tells you how many players arrive
through invites.

## Steps

1. **Friendships on the server** (done). Migration with `friend_invites`,
   `friendships`, the invite and friend functions, and SQL tests: accepting
   twice, your own code, unknown code, full list, removal from either side.
2. **Snapshots on the server** (done). `kingdom_snapshots`, `take_snapshot`,
   the cron job, the snapshots in `get_friends`, and `friend_settings`. Tests: a non-friend can't
   read a snapshot, a removed friend can't either, the castle is always
   inside the outline, and the job runs once per game day per player.
3. **Invite and accept in the app** (done). `friendsApi.ts`, the Friends screen,
   the share sheet, the `friend` function, the `friend/[code]` route, and entering a code by hand.
   Check: two phones (or a phone and a debug account) become friends from a
   shared link.
4. **Friends on the map** (done, without a switch to hide them).
   `FriendsLayer`, the castles and the card. Check: a friend's land shows in
   their color, and a walk shows up for them the next game day, not before.
5. **Friends list management** (done). Remove, hide the kingdom, reset code.
   Check: removing a friend takes their land off both maps on the next load.
6. **The kingdom card** (done). `get_kingdom_card`, the `kingdom-card` Edge
   Function and the `kingdom-cards` bucket on the server. In the app, the card on
   the Friends screen and in the invite. Check on both phones: the picture arrives
   together with the message in the chat apps people use.
7. **Links with previews, for people without the app** (later, once the app
   is in the stores). The invite link only works when the app is
   installed, and chat apps show no preview for it. Add a web page at a
   domain you own, such as `https://example.app/friend/K7QM4XRP`:
   - It opens the app when it's installed (Android App Links and iOS
     Universal Links), and sends people to the store otherwise.
   - Its Open Graph tags (`og:title`, `og:description`, `og:image` pointing
     at the kingdom card) make chat apps show the card and "Join my kingdom
     in Sneakers & Swords" under the link.
   - Chat apps read those tags without running scripts, so each invite's page
     has to be built on the server. A static host can't do that. A small
     function on Cloudflare Workers or Netlify Functions can, with free
     plans that cover this. Supabase Edge Functions can't serve web pages on
     Supabase's own domain, but they can serve the card image.
   - Until then, testers get the code in the message and on the card.

## Risks and open questions

- **Accounts can be lost.** Players start as anonymous Supabase users. A
  reinstall or a new phone starts a new account, and its friendships are gone,
  unless the player saved their kingdom to an email address
  ([accounts](accounts.md)).
- **Big kingdoms.** The outline of a dense 4 × 4 km realm is about 120 KB, and
  taking its snapshot costs about as much as the player opening their own map.
  If 50 large friends get slow to load, cap the vertex count per friend.
- **Cards reach strangers.** A link preview shows to everyone in a group
  chat, and to anyone the link is forwarded to. That's why the card has no
  map under the shape. A very distinctive shape could still be recognized by
  someone who knows the area well. The Friends screen shows the card and says
  what's on it before it's sent.
- **Card rendering cost.** Drawing takes about a third of a second, and about 1.3
  seconds in a function that has just started (measured on a laptop). Edge
  Functions may use 2 seconds of processor time per request, so keep clip paths,
  filters and see-through groups out of the SVG: each costs resvg an extra layer.
- **Friends far away.** A friend in another city is off-screen. "See on the map"
  in the friends list flies there.
- **Painted map.** The Legend map renderer paints only the player's own
  land. Friends' land stays an outline over the painting for now.
