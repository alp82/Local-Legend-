# The map reveal and first mines

The first time a new player sees the map, the app shows them what the game
does to their own streets, in about ten seconds. Then it leaves glowing "?"
marks over the two mines nearest them, so the first walk has somewhere to go.

## When it plays

Finishing the welcome pages makes the reveal due (the phone's `map_reveal`
key, `pending`). It plays once three things are true:

- The hero has been chosen (the hero picker no longer covers the map).
- The Map tab is in front.
- The app knows where the player is, or where they want to start (below).

Until then, the map shows only the street map: no painting and no Mist.

### Without location

**The app asks for location in one place only: the shoe, when the player starts
a walk.** Everything else works without it, so a new player can go straight to
building.

A new player whose position the app doesn't know gets a card on the map,
"Where do you want to start?", with two answers. Neither is about location:

- **Pick a place** opens the map with a flag in the middle ("Find your
  neighborhood"). It starts at the city of the phone's time zone
  (`mobile/src/lib/timeZonePlaces.ts`), since that's all the app knows. The
  button says **Zoom in** until the view is close enough to be a neighborhood
  (zoom 13), then **Start here**.
- **Not now** goes on with the game: the map looks as usual, under the Mist, and
  the first steps start. The card doesn't come back. A flag button on the map
  opens the same picker, and the reveal waits (`later` in `map_reveal`) until
  they pick a place or start their first walk with location on.

The picked place (the phone's `start_place` key,
`mobile/src/hooks/use-start-place.ts`, the pure part in
`mobile/src/lib/startPlace.ts`) stands in for the player's position: the
reveal plays there, the first mines and the first detours are looked for
around it, and its streets are painted. A real position always wins over it.
A player who has a castle and no location sees the map open there, and isn't
asked.

Only walking needs location, and with it everything a walk brings: land, the
castle (it stands on walked land) and lairs near it. Tapping the shoe explains
that and then asks. The reveal waits until those questions are answered.

The reveal is kept as due until it ends, so closing the app halfway plays it
again from the start. Players who had a Ruler before this shipped never see
it. The debug screen's **Play the map reveal again** makes it due again.

## The four beats

`mobile/src/lib/mapReveal.ts` has the timeline and the words.
`mobile/src/hooks/use-map-reveal.ts` plays them.
`mobile/src/components/map-reveal.tsx` shows the words.

| Starts at | Beat | On the map | Words |
| --------- | ---- | ---------- | ----- |
| 0 s | Streets | The plain street map, close in on the player (the hero marker) | This is your neighborhood. |
| 2.6 s | Paint | The painted land washes in over 1.8 s; the camera tilts and turns | Here, it's a kingdom. |
| 6.4 s | Mist | The Mist closes in from 1.8 km out to the player over 2.8 s, with a thicker rolling front; the camera pulls back | But the Mist has swallowed it. |
| 9.6 s | Mines | The "?" marks rise; the camera goes flat and frames the player and the marks | Something glints in the Mist. |

- The last beat waits for **Let's go**, which shows after 1.4 s. **Skip**
  (top right) ends the reveal at any point and moves straight to the last
  view.
- While it plays, the game's own bars fade out and the tutorial bar hides.
  The overlay takes every touch, so the camera stays the reveal's. The follow
  camera holds still meanwhile (`hold` in `use-follow-camera.ts`). Afterwards
  it follows the player again from the framed zoom.
- If there's no mine near, the last beat says "Walk, and the Mist gives
  way." While the mines are still being looked for, it says "Looking
  into the Mist…".
- With Reduce Motion on, the camera jumps instead of flying, and the Mist
  closes at once.

### How the map draws it

- **The painted land** is the Legend map layer
  (`components/legend-map-layer.tsx`). Its `fade` prop scales every layer's
  opacity, and MapLibre eases each change over 1.8 s. During the reveal the
  layer is mounted even when the server's Legend map is switched off. In that
  case it shows only the painted land drawn from the street map's own data,
  and it unmounts after the reveal.
- **A new player's painting usually comes just after the reveal.** The server
  paints only near the player's own ground. A new player's ground is where they
  start: the app sends it as soon as it knows their position
  (`useLegendMapStart`, [legend-map-deploy.md](legend-map-deploy.md)). That's
  the moment the reveal begins, and the first tiles take about 10 to 25 s to
  paint. So unless their area was pre-painted, the reveal shows the painted
  land, and the painting fills in once it's done.
- **The closing Mist** is the usual Mist layer (`FogLayer`). It is given the
  whole world minus a billowing circle around the player, shrinking every
  50 ms. Three bands just past the circle (`MistFrontLayer`) thicken it at the
  front. When the circle reaches zero, the shape is the whole world. That is
  the same as the usual Mist over a player with no land, so the usual Mist
  takes over without a seam.

## First mines

A new player has no land, so the map shows them no mines: `get_sites` hides
everything deep in the Mist, and the `sites` Edge Function fetches no map
areas for them. First mines go around that, once.

- The app sends the player's position to the `sites` Edge Function as
  `{ firstMines: [lng, lat] }`.
- The function leases the map areas within 1.2 km that still need a fetch
  (`claim_first_mine_areas`, at most 4 a call) and ingests them as usual.
  Then it calls `first_mines` as the player.
- `first_mines` waits until every area in reach has loaded. Until then it
  answers `ready: false`, and the app asks again every 1.5 s. An area whose
  fetch failed doesn't hold it up.
- Once everything is loaded, it picks the two nearest mines within 1.2 km
  and keeps them in `public.player_first_mines`. It returns them nearest
  first, each with its position and whether it's captured.
- The pick happens once per player, ever, and only while they have no land.
  Later calls, from anywhere, return the same mines. So the call can't be
  used to map mines elsewhere.
- A player who already has land gets none. A pick that finds no mine isn't
  kept.
- A mine's kind and name aren't returned: the "?" keeps the secret until the
  player walks near it.

The numbers (2 mines, 1.2 km, 4 areas a call) are in
`private.first_mine_rules()`. The SQL is
`supabase/migrations/*_first_mines.sql`, the tests
`supabase/tests/first_mines_test.sql`.

### The marks

The app keeps the picked mines on the phone (the `first_mines` key,
`mobile/src/hooks/use-first-mines.ts`), so the marks show at once on the next
start. It asks the server again whenever the player's land changes, to learn
which mines were captured. A mine counts as captured when it's on the
player's land, or when capturing it has ever paid. Once every mark is
captured, or none was found, it stops asking.

After the first mines, every other mine the Mist still covers gets the same mark: the ones the
sites function returns as `silhouette`, near the player's land or castle
([supabase/README.md](../supabase/README.md#sites)). `hiddenMines` in `mobile/src/lib/mapReveal.ts`
puts the two together, once each. The mine's painting shows once its land is the player's.

On the map (`MysteryLayer` in `components/map-layers.tsx`), each mark is a
gold "?" bobbing over a breathing glow, drawn over the Mist. The "?" art comes
from `mobile/scripts/generate-mystery-mark.mjs`. Tapping a mark opens a card
that says it's a mine and how far away it is, from the phone's last known
position. The tutorial's walk step says to head for a glowing "?".
