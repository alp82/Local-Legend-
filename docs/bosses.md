# Weekend bosses

Every Saturday and Sunday a boss comes out of the Mist. Players walk to it, fight it once, and a
win leaves a piece of an artifact: a small bonus that lasts. Three pieces of the same artifact
merge into a much stronger one.

The weekend is the time people have for a longer walk, so the boss gives that walk somewhere to go.
It's the same boss for everybody that weekend, so friends can talk about it, and it comes back
every fourth weekend, so a player gets to know it.

## The rules

- **Four bosses take turns**, one each weekend, always in this order. The first, the Rhino Brute,
  comes on Saturday, 26 December 2026.

  | Boss | Weak to | Fights | Artifact | What it gives |
  | --- | --- | --- | --- | --- |
  | Rhino Brute | Pikemen | It charges, faster every time | Rhino Horn | Attack against lairs and bosses |
  | Goblin Trickster | Archers | Some rings back off before they close | Goblin Keys | Gold from the Keep every day |
  | Storm Shaman | Knights | Fast, each time somewhere else | Storm Amulet | Army and scouts travel faster |
  | Stone Elder | Battlemages | Slow, then all at once | Stone Crown | Defense against surges |

- **It's here from Saturday 4 a.m. to Monday 4 a.m.**, the player's own time (game days start at
  4 a.m., see [analytics](analytics.md#game-day)). All week its places show on the map, faint, so
  players can plan their walk.
- **To fight, be within 100 m** of one of its places. The phone's own error is forgiven up to 50 m
  more. The position is taken once, when the player taps Fight.
- **One fight a weekend, win or lose.** Nothing is lost: no units, no resources.
- **Practice is free**, any day, anywhere, and pays nothing. It's the same fight, to learn the
  boss's rhythm before walking there.

## The fight

Five strikes. For each, a ring closes on a target over the boss's picture; the player taps when
they meet. A perfect tap does 1.5 times its share of the player's Attack, a good one its share, a
missed one half. Each boss has its own rhythm, always the same, so it can be learned
(`BOSSES` in `mobile/src/lib/bosses.ts`): the Brute's rings come faster every time, the Goblin's
sometimes back off before closing, the Shaman's land in a new spot each time, and the Elder's creep,
then rush.

- **Timing is measured from when the ring starts**, not from what's drawn, so a slow phone isn't
  unfair. A tap counts the moment the finger touches the screen.
- **Perfect** is within 75 to 90 ms of the moment, by boss, and **good** within 200 to 220 ms. A
  ring that isn't struck by then is a miss.
- **The fight ends** when the boss's health is gone, or after five strikes.
- **A flawless win**, every strike perfect until it falls, leaves **two pieces** instead of one.
  A boss comes back only every four weeks, so three pieces would otherwise take at least nine
  weekends; the best players get there in five.
- With a **screen reader** on, every tap is a good strike and rings don't run out. With **Reduce
  Motion**, the boss stands still and nothing flashes; the rings still close, as they are the game.
- Leaving a real fight halfway isn't possible: the close button is gone once it starts, so a bad
  start can't be undone with a second try. If the fight can't be sent, the app keeps the strikes and
  offers to send them again; it sends the same request id, so it counts once.

**The strikes come from the phone.** The server checks where the player is and that it's the
weekend's only fight, but it trusts the grades. Someone changing the app could win every fight.
Bosses pay too little for that to matter much, and each player can fight only one a week.

## How strong a boss is

Its health is the larger of:

- 90 at Keep level 1, times 1.35 for every Keep level above it, and
- 85% of the player's own Attack when the week's boss is made (the first time the app asks for it
  that week), not counting heroes and artifacts.

So a bigger army never flattens it. What the player does after that is their edge: units they
recruit during the week, units of the kind it's weak to (half again as strong), their hero's gift
and their artifacts.

- Until their first win, a player's bosses have **70%** of that health.
- Each win against the same boss makes it **10% tougher** next time, three times at most.

The player's Attack is the Ruler's own (40, and 10 more for each Ruler level) and every unit at
home, as in a defense. Units don't leave home and aren't at risk.

The card shows the odds from Attack against health:

| When Attack × … ≥ health | The card says |
| --- | --- |
| 0.5 (all missed still wins) | You can’t lose this one. |
| 1 (all good) | Land your strikes and you’ll win. |
| 1.5 (all perfect) | You’ll need some perfect strikes. |
| none | Too strong for you now. Recruit more units. |

## What a fight pays

| | Gold | Wood | Stone | Crystal | Gems | XP |
| --- | --- | --- | --- | --- | --- | --- |
| A win, at Keep level 1 | 600 | 8 | 8 | 3 | 2 | 150 |
| A loss, at Keep level 1 | 150 | – | – | – | – | 40 |

Gold, wood and stone grow by 1.2 for each Keep level above 1. A win also leaves a piece of the
boss's artifact.

## Artifacts

| Artifact | Each loose piece | Merged: ★ | ★★ | ★★★ |
| --- | --- | --- | --- | --- |
| Rhino Horn: Attack against lairs and bosses | +3% | +20% | +28% | +35% |
| Goblin Keys: gold from the Keep | +5% | +25% | +35% | +45% |
| Storm Amulet: army and scouts' speed | +5% | +30% | +45% | +60% |
| Stone Crown: Defense against surges | +3% | +20% | +28% | +35% |

- A loose piece counts at once, up to three. Merging three makes the artifact whole (★); three
  more pieces give it a second star, and three more a third.
- An artifact counts by itself, everywhere: the server adds it in `private.hero_bonus`, next to the
  hero's gift. There's nothing to equip.
- The Ruler screen shows all four. A tap opens one: what it gives, which boss leaves it, and the
  Merge button when there are three pieces. A win that brings the third piece offers to merge
  straight away.

## Where it stands

Each player gets up to three places for the weekend, kept for that weekend:

1. **One near the castle**, 400 m to 1.5 km away: the best landmark there, else a park or a
   square, else a path or a street, else a street on the player's own land, up to 2.5 km. So every
   player has a boss within a walk, in a city or not.
2. **Up to two more at the best landmarks within 5 km**, at least 1.2 km apart. In Montreal that's
   places like the Old Port, downtown squares or Mount Royal's lookouts.

**Which landmarks count most.** The map is cut into blocks about 400 m wide; a block scores for
everything worth seeing in it (attractions and castles count most, then museums, viewpoints,
monuments, ruins and historic places, then parks and artworks), up to a limit, so the places people
go to come out on top, and its best named place stands for it. The order turns with
the weekend, the same way for everyone, so neighbors and friends get the same places. A place the
player had in the last three weekends counts a quarter, so places change.

**Rural players** get their near place like everyone (a park, a path or their own street if
there's nothing else), and landmarks only if there are some within 5 km.

**Before Saturday**: the places are picked the first time the app asks for them in the week before,
once the map around the castle has loaded; the app asks the sites Edge Function to load what's
missing (6 areas at a time, nearest first). A player who moves their castle more than 1 km gets new
places, unless they've already fought that weekend. A player without a castle gets places around
where they are, or the place they picked to start.

## On the screen

- **The map**: its face in a spiked ring at each place (`BossLayer` in
  `components/map-layers.tsx`). Faint, with "Saturday" under it, until it's here; then glowing red
  and pulsing, with its name; faint again once fought. A tap opens its card.
- **Activity**: a "Weekend boss" row all week, with when and where. A tap flies there and opens
  the card.
- **"A weekend boss is here"**: once a weekend, the first time the map opens while it's here and
  nothing else is showing; "Show me" flies to the place near the castle and opens the card.
- **The card** (`components/boss-card.tsx`): its picture, the place and how far, its rhythm, when
  it leaves, the player's Attack against its health with the odds, the unit it's weak to, the piece
  it leaves and the loot, and its other places (a tap shows one on the map). Fight, or Practice.
- **The fight** (`components/boss-fight.tsx`), full screen.
- **After it** (`components/boss-windows.tsx`): a win is a celebration, the boss fading as its
  piece flies into the artifact; a loss shows how close it was, what it paid, and the next boss.
- **Merging** (`components/artifacts.tsx`): the three pieces draw together and burst into the whole
  artifact, with the `merge` sound.

No push notification announces bosses: it would need a new native module, so a new app build.

## Art and sound

The bosses are the four lair monsters, cut from the lair monsters' painting by
`mobile/scripts/cut-boss-art.mjs`:

- `assets/bosses/<boss>.jpg`: the boss alone (360×288 dp, at 3×), fading into the cards' navy at
  the sides and bottom.
- `assets/map/boss-<boss>.png`: its face in a spiked red ring with a point below, for the map.
- `assets/bosses/<artifact>-1|-2|-3.png`: the three pieces of the medallion, each on the whole
  medallion's canvas so they lie exactly over `-dim` (nothing found yet); `-great` is the merged
  medallion in a studded gold ring.

They are drawn from the existing painting until dedicated art is made. Prompts for it, in the
painting's style (warm, painterly fantasy, soft rim light, dark cave background):

- *Rhino Brute boss*: "A hulking rhino warrior grinning, horn chipped, leather armor with rivets,
  standing in a torchlit cave, three-quarter view, waist up, room around it for a fading edge."
- *Goblin Trickster boss*: "A sly goblin juggling a ring of brass keys, crooked smile, patched hood."
- *Storm Shaman boss*: "A lizard shaman with a staff crackling with blue lightning, robes whipping."
- *Stone Elder boss*: "An ancient stone giant with moss in its cracks, eyes glowing amber."
- *Artifacts*: "A round bronze medallion, game icon, centered on a transparent background: a rhino
  horn / three goblin keys / a storm amulet with a lightning bolt / a stone crown", each also broken
  into three jagged pieces.

The sounds are synthesized by `mobile/scripts/generate-sounds.mjs` ([sound](sound.md)).

## Server

`supabase/migrations/20261226090000_weekend_bosses.sql`; numbers in `private.boss_settings()` and
`private.artifact_settings()`.

| Function | Who | Does |
| --- | --- | --- |
| `get_bosses(p_lng?, p_lat?)` | player | The weekend: boss, when, health, the player's Attack, places, the fight if fought, the next boss, artifacts and rules. Makes the weekend the first time. |
| `fight_boss(p_spot, p_lng, p_lat, p_accuracy, p_strikes, p_request_id)` | player | Checks the time, the distance and that it's the first fight; pays it, once per request id. |
| `merge_artifact(p_artifact, p_stars)` | player | Merges three pieces to that many stars; asking again for the same stars does nothing. |
| `claim_boss_areas(p_user, p_lng?, p_lat?)` | service role | Leases the missing map areas around the castle, for the sites Edge Function (`{ bosses: true, at? }`). |

Tables: `boss_weekends` (a player's weekend: boss, health, made when), `boss_spots` (its places),
`boss_fights` (one per player and weekend), `player_artifacts` (pieces and stars). Players can't
read or write them directly. A fight records the `boss_fought` event ([analytics](analytics.md))
and a `boss` line in the resources ledger.

Tests: `supabase/tests/bosses_test.sql` (database), `mobile/src/lib/__tests__/bosses.test.ts`
(app).
