# Welcome pages, first steps and new buildings

This page describes how the app teaches a new player the game: three welcome
pages, five first steps done in the game itself, and a card for each new
building. It all lives in the app; the server knows nothing about it.
Between the hero picker and the first steps, the map reveal shows the player
their own streets turning into a kingdom under the Mist
([map-reveal.md](map-reveal.md)).

## Welcome pages

A new player (no Ruler yet) sees three pages before picking a hero
(`mobile/src/components/welcome.tsx`, shown by
`mobile/src/app/(tabs)/_layout.tsx`):

| Page | Says |
| ---- | ---- |
| Your walks | The streets you walk become your land; walking pays gold, wood and stone; new streets pay the most and raise your level. |
| Your kingdom | Spend what you earn on buildings, each giving something new; build once a day, three times on the first; the Keep pays gold every day, even without walking. |
| The Mist | It attacks every Sunday night (the surge); Walls and units at home hold it back; send your army to lairs in the Mist for loot. |

They're swiped or tapped through, with Skip on the first two. The last
button, "Choose your hero", opens the hero picker. They show once per
install (the phone's `welcome_seen` key). A player who already has a Ruler
never sees them at launch, but anyone can read them again from the Ruler
screen, in **Settings** (the gear), under **How to play**.

The pages are kept short on purpose: everything else is taught by doing.

## First steps

Finishing (or skipping) the welcome pages starts the first steps
(`mobile/src/lib/tutorial.ts`). One step shows at a time, in a slim bar just
above the tab bar on every tab (`mobile/src/components/tutorial-bar.tsx`):

| # | Step | Tab | Done when | Pointed at |
| - | ---- | --- | --------- | ---------- |
| 1 | Build a Barracks | Kingdom | The Barracks is built | The Barracks plot |
| 2 | Recruit Pikemen | Army | Any unit is at home or away | The Pikeman card |
| 3 | Build the Walls | Kingdom | The Walls are built | The Walls plot |
| 4 | Claim your first land | Map | The player holds any land | The shoe, until it's on; the hint names the "?" marks ([map-reveal.md](map-reveal.md)) |
| 5 | Raid a lair | Map | A march on a lair was sent, or a lair beaten | (Lairs button) |

- The first three can be done in the first minute, with the starting
  resources and the founding day's three constructions; the last two need a
  real walk.
- The first three need no location, so they work before a player allows it.
- **Go ›** opens the step's tab. On the map, the lair step's button opens the
  Activity panel, where the lairs are listed.
- A step is done when a screen sees it done, in any order: a player who walks
  first finds step 4 already ticked when they reach it. The Kingdom and Army
  tabs report the buildings and units, the map the land and the raids
  (`reportTutorial`). Done steps stay done.
- A step just done shows a tick ("Barracks built!") for two seconds, then the
  next step.
- After the fifth, the bar opens into "Your kingdom is ready!" with three
  lines on what's next (walk often, build once a day, keep units home on
  Sunday night). **Continue** closes it for good.
- The ✕ skips the steps, after asking.

Progress is kept on the phone (the `tutorial` key: whether it's running, the
steps done, and whether it's finished). Reinstalling the app doesn't start
it again, since the player has a Ruler by then. The debug screen's **Restart
the first steps** starts them again for testing.

## New buildings

When a building's first level is built, a card says what it lets the player
do now (`mobile/src/components/building-unlock-card.tsx`, the text in
`mobile/src/lib/buildingUnlocks.ts`, with level 1's numbers from the rules).
Most have a button that opens the building to do it:

| Building | Button |
| -------- | ------ |
| Treasury, Tavern, Cartographers' Guild, Grail Wonder | (none) |
| Walls | See this week's surge |
| Barracks, Archery Range | Recruit Pikemen, Recruit Archers |
| Watchtower | Send a scout |
| Stable, Mage Guild | See the Stable, See your spells |
| Trading Post | Trade |
| Order of the Dawn | Place a beacon |
| Dawn Gate | See the Angels |

The card follows the build (it only shows right after a first level), so it
shows once per building. It waits until the building's own card has closed,
since a phone shows one card at a time.
