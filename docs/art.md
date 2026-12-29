# Art: from UI Assets to the game

The painted art lives in `UI Assets/`. `mobile/scripts/cut-ui-assets.mjs` removes the white
backgrounds and writes the app-sized copies (1x, 2x and 3x) to `mobile/assets/`. After you add or
change a file in `UI Assets/`, run it from `mobile/`:

```bash
node scripts/cut-ui-assets.mjs
node scripts/cut-unit-art.mjs   # the units, see "Unit art"
node scripts/cut-lair-art.mjs   # the lair card, battle report and chest card, see "The lair screens"
node scripts/paint-card-art.mjs   # the scenes at the top of the cards, see "Card scenes"
node scripts/paint-loading-art.mjs   # the loading screen and the phone's splash, see "Loading"
node scripts/generate-kingdom-sky.mjs   # the sky above the kingdom scene (after changing scene.jpg)
node scripts/cut-hero-marker.mjs   # the hero on the map, see "The hero on the map"
```

Only art the code uses ships in the app. Unused files in `mobile/assets/` cost nothing on phones.

## Where each file goes

The art and the design document don't always use the same names. The game's names win, so the
code and the design document stay consistent.

| File in UI Assets | In the game | App file | Used now |
| --- | --- | --- | --- |
| Inside castle view - clean | **The kingdom scene**, with a spot for every building, and the sky painted on above it (`scripts/generate-kingdom-sky.mjs`: the painting's top rows carried up into deeper blue with soft clouds), shown where the scene sits below the top bar | `kingdom/scene.jpg`, `kingdom/sky.jpg` | Kingdom screen |
| Castle 1–3 | **Keep**, looks for levels 1, 2–5 and 6–10. The scene paints the Keep on its hill, so this art shows in the Keep's sheet, and as Home on the map | `kingdom/keep-*`, `map/home-castle-*` | Keep's sheet, map |
| Barracks 1–3 | **Barracks** (Pikemen) | `kingdom/barracks-*` | Kingdom scene |
| Treasury 1–3 | **Treasury** (storage caps, Ruler 1) | `kingdom/treasury-*` | Kingdom scene |
| Mage guilde 1–3 | **Mage Guild** (spells, Ruler 5) | `kingdom/mage-guild-*` | Kingdom scene |
| Trading 1–3 | **Trading Post** (trades, Ruler 5) | `kingdom/trading-post-*` | Kingdom scene |
| Cartographer guild 1–3 | **Cartographers' Guild** (wider walking strip, Ruler 15) | `kingdom/cartographers-guild-*` | Kingdom scene |
| Archery 1–3 | **Archery Range** (Archers, Ruler 3) | `kingdom/archery-range-*` | Kingdom scene |
| Stables 1–3 | **Stable** (bike strip, Ruler 5) | `kingdom/stable-*` | Kingdom scene |
| Fantasy Tavern 1–3 | **Tavern** (richer offers, Ruler 3) | `kingdom/tavern-*` | Kingdom scene |
| Watchtower 1–3 | **Watchtower** (offers a day, surge warning, Ruler 3) | `kingdom/watchtower-*` | Kingdom scene |
| Gold Mine Upgrade Progression 1–3 | **Gold Mine**, conquered on the map | `map/gold-mine-*` | Map, mine card |
| Stone mine 1–3 | **Quarry** (stone), claimed by walking | `map/quarry-*` | Map, mine card |
| Sawmill 1–3 | **Sawmill** (wood), claimed by walking | `map/sawmill-*` | Map, mine card |
| Crystals mine 1 | **Crystal vein**: the map marker for a crystal detour offer | `map/crystal-vein` | Not yet |
| Gems mine 1 | **Gem vein**: the map marker for a gem detour offer | `map/gem-vein` | Not yet |
| Resources: gold, wood, stone, crystals, gems | Resource icons, and large for what a cache holds | `ui/resource-*`, `ui/loot-*` | Top bar, cache card |
| Cache - Hidden chest | **Detour caches**: the chest overgrown with ivy, glowing in the cache's color on the map | `map/cache-*` | Map, cache card |
| Camp - Monster lair | **Mist camps**: one lair for every camp, bigger for bigger camps, grey once defeated | `map/camp-*` | Map, camp card, battle report |
| Camp - Lair monsters | **The lairs' monsters**: Goblin Trickster, Rhino Brute, Storm Shaman, Stone Elder, cut as round portraits | `monsters/*` | Camp card |
| Camp - Lair monsters, again | **The weekend bosses**, until they get their own art ([bosses](bosses.md#art-and-sound)): each monster alone, fading into navy; its face in a spiked ring for the map; and the artifacts' medallions, whole, dim and in three pieces (`scripts/cut-boss-art.mjs`) | `bosses/*`, `map/boss-*` | Map, boss card, fight, Ruler screen |
| Inside castle view (both mockups) | The reference for the interface style | `ui/tab-*`, `ui/ruler-portrait` | Tab bar, top bar |
| Example - map screen | **The map screen's look**: the top bar, the stat chips and the walk bar; the chips' footsteps, flag and Mist orb are cut from it. They're sharp up to 24 dp | `ui/icon-steps`, `ui/icon-flag`, `ui/icon-mist` | Map screen |
| Example - deed earned | **The "Deed earned" card**: its laurel branch, ribbon (lettering painted out) and banners-and-mountains backdrop, each recolored for bronze, silver and gold by `scripts/generate-deed-art.mjs`, which also draws the light rays, glow, sparkle and gold leaf | `deeds/*` | Legends screen |
| Example - lair card | **The lair card**: the lair in its mountains between two torches (the close button painted out), the steel Defense shield and the VS shield | `lair/card-hero`, `lair/icon-defense`, `lair/icon-vs` | Camp card, battle report |
| Example - chest card | **The chest card**: the chest overgrown with ivy in golden light (the close button painted out) | `lair/chest-hero` | Cache card |
| Example - lair victory | **The battle report**: the lair in golden light under the green "Victory!" ribbon and its laurels (the red plate under it and the close button painted out), the chest on its gold, the green swords and the XP star | `lair/victory-hero`, `lair/chest`, `lair/icon-attack`, `lair/icon-xp` | Battle report, "Chest opened!" |
| Profile - background | **The Ruler screen's backdrop**: the castle, waterfalls and bridge, the hero standing on the stone terrace, low enough to clear a phone's camera | `heroes/*-banner` | Ruler screen, level-up card |
| Map hero - walking, Map hero - idle, Map heroine - walking, Map heroine - idle, Map hero - compass circle | **The hero or heroine on the map**, in place of the location dot: 8 walking and 8 standing frames each with the painted ring cut away, and the compass circle they stand on | `map/hero-walk`, `map/hero-idle`, `map/heroine-walk`, `map/heroine-idle`, `map/hero-compass` | Map |

Tiers: buildings and mines have 3 looks but up to 10 levels. `artTier` in
`mobile/src/lib/kingdom.ts` picks the look from the level, so that the first upgrade always
shows:

| Top level | Look 1 | Look 2 | Look 3 |
| --- | --- | --- | --- |
| 5 (mines) | 1 | 2–3 | 4–5 |
| 7 (Barracks) | 1 | 2–4 | 5–7 |
| 10 (the other buildings) | 1 | 2–5 | 6–10 |

The same look shows everywhere: the kingdom scene, a building's or a mine's card, and the map,
where a captured mine is drawn at its level and Home at the Keep's. A mine still to capture shows
its first look. White left between the beams and wheels of a painting is cut out by naming a spot
in it (`GAPS` in `mobile/scripts/cut-ui-assets.mjs`).

## Decisions

### One look

Every screen and card takes its colors from the painted building screen
(`UI Assets/Template - building screen.png`): deep blue-navy panels, thin gold frames, cream
titles in the serif, and one blue button with a gold rim for the thing to do. The colors live in
`mobile/src/components/theme.ts`. A new screen or card is put together from these pieces instead of
its own colors, buttons and frames:

- **On a screen** (`mobile/src/components/ui.tsx`): `Card`, `Title`, `SectionLabel`, `Button`, the
  `Chip` (a small pill with a picture, a spinner, or a ✕ when tapping it cancels), `BackButton` at
  the top left, `SkipButton` at the top right, and `ErrorNote`.
- **In a pop-up** (`mobile/src/components/lair-ui.tsx`): `PopupCard` (or `PopupCardView` inside a
  screen that's already a pop-up), `NamePlate` in one of the `PLATE`
  colors, `RuledLine`, `SectionTitle`, `MainButton`, `QuietButton` for the way out, `StatusBox`, and
  `CloseButton`, the ✕ in a gold ring at the top right. Every pop-up darkens what's behind it by the
  same `UI.scrim`.
- **Every pop-up opens in an `AppWindow`** (`mobile/src/components/window.tsx`), never in React
  Native's `Modal`. On iOS a `Modal` is a screen of its own, and one that opens while another
  closes, or while the layout animates, can leave an invisible or black one behind that swallows
  every touch: a new player's screen went black after building the Barracks. An `AppWindow` is a
  plain view that the `WindowHost` around the app draws on top, so nothing can be left behind.
- **On the map** (`mobile/src/components/map-panel.tsx`): `MapPanel`, a small panel at the bottom for
  what was tapped or asked, with the map still in reach.
- **Rewards** are `LootTiles` (`mobile/src/components/celebration.tsx`), up to five in one row. The
  pictures of the resources are in `mobile/src/components/loot-art.ts`. Use them, not an emoji.
- **What went wrong** goes through `errorText` (`mobile/src/lib/errors.ts`), which says it plainly
  when there's no connection.

And a few rules:

- **Light, not heavy.** Frames are a hairline (1 to 1.5 dp), not 2 dp; text is bold, not black;
  the navy is a step lighter than near-black, so the paintings stay the brightest thing on
  screen.
- **Color means something.** Blue is the button to press. Gold is rewards, levels and section
  labels. Green is ready, or the next level. Red is missing, or danger. Violet is magic.
- **No one-off dress.** The Ruler screen's sections are all the same card; only the kingdom
  card keeps its painting behind it, and the surge card a faint wash of Mist.
- **One word for one thing.** A level is "Lv 3". The Mist's homes are lairs, not camps. A unit goes
  by its Tier II name everywhere once that's open.
- **Ready, idle, locked.** On the Army screen a unit you can recruit now has a gold frame and a
  green "N ready" badge; one with none left this week is plain; one whose building isn't built
  is faded, edged in grey, and shows a lock over its picture.

### The Ruler screen

From the top: the hero standing on the left with the level shield, name, levels and XP beside
them; the hero's gift; this week's walk against the next weekly goal, and the journey so far
(km walked, land ever held, chests found); this Sunday's surge, the Mist's strength against
your defense, with how much is missing and a link to the kingdom; the kingdom; the treasury,
each resource against its storage and what arrives each day without walking (the Keep's tax
and the mines); and the next three unlocks. The income and the journey come from
`get_ruler_stats` (`supabase/migrations/*_ruler_stats.sql`).

### Three tabs: Map, Kingdom, Army

The mockup has five tabs: Map, Army, Kingdom, Battle, Store. The app uses the design document's
tabs instead, styled like the mockup. The selected tab is gold with a short gold bar under it.

- **No Battle tab.** Units never fight on screen: sieges and conquests are worked out by the
  server, and the results arrive later as a report. What a Battle tab would hold (march orders,
  the army's strength, battle reports) belongs on the Army screen and in the Chronicle.
- **No Store tab.** The design document keeps the store off the map on purpose: you reach it
  from the Kingdom and Chronicle headers, so the game never looks like it's selling while you
  walk. It also protects the promise that walking, not paying, builds your kingdom. There's no
  store yet, so nothing is lost.
- **The Chronicle comes later.** Monday's surge report, the week's recruits and the season's
  story will land there, and that's what brings players back each week. Its icon is the
  mockup's letters button (`assets/ui/tab-chronicle.png`). It joins the bar when its screen
  exists; a greyed-out "Soon" tab only took space.
- **Order.** Map comes first, because it's the home screen. Kingdom is next, as the evening's
  main stop.

### No crystal or gem mines

The art has Crystal and Gem mines, but the game doesn't have them, on purpose. Crystal and
gems are what walking pays for: waterside walks, hills, detours and bosses. Passive mines would
pay them out without walking, and would get around the weekly limit on buying rare resources.
Only three kinds of mine exist: Quarry, Sawmill and Gold Mine.

The art still fits the game as map markers. 35% of detour offers pay crystal and 10% pay gems,
so a crystal vein or a gem vein on the map shows what's waiting just off your route, like the
design document's "Crystal vein, +4 min on your way to work."

### Castle is the Keep

The game calls the main building the Keep: it gates every other building, sets the gold tax
and draws the Mist. The Castle art is its look.

### The map shows only what the game uses

The sites function returns places (cafés, artworks, viewpoints, monuments…) and mines. The map
shows only mines (Sawmill, Quarry, Gold Mine), because places are for place cards, which come
after the MVP. Places come back by adding `'place'` to `MAP_SITE_KINDS` in
`mobile/src/app/(tabs)/index.tsx`. Detour offers still use landmarks as spots.

### The Mist

The Mist is deep purple-blue cloud over all unclaimed land. It thickens with distance from the
nearest claimed land, not from the player:

- **At the border** it's about 60% opaque, so the streets and fields just past it show through.
- **Further out** it thickens faster and faster (the bands add `(d / 200 m)^1.5` of the rest).
- **From 200 m** it's solid, and nothing under it shows.

How it's drawn (`mobile/src/components/map-layers.tsx`):

- **The base Mist** covers all unclaimed land at 55% (`MIST_NEAR_OPACITY`), cut exactly along
  the claimed border (`buildFog`).
- **The bands** (`mobile/src/lib/mistBands.ts`) are rings of land 20 m wide around claimed land,
  each a little thicker, then solid Mist past 200 m. They're found from a grid of distances
  around the claimed land (10 m apart, coarser for a very large realm), once per territory
  change: about 30 ms for a 2 km² realm, 0.2 s for the 50 km² test realm in Node. The perf
  readout shows the time.
- **Textures** (`mobile/scripts/generate-mist-texture.mjs`): layered clouds over all of it, more
  of them in the outer bands, and two tiles of swirling wisps with faint gold specks. The map
  cross-fades the two swirl tiles every 9 s, tweened natively, so the Mist drifts and the specks
  glimmer.
- **The border** keeps its inked line and has a soft gold glow along it.

The Mist button switches between High (the default, as above), Full (solid everywhere) and Off.
Mines under the Mist show only as gold "?" marks ([map-reveal.md](map-reveal.md#the-marks)). Change a seed or a color in the texture
script and run it again to repaint the tiles.

### Art still missing

- **Walls**: the wall and gate painted into the scene stand for them. The level shows on the gate.
- **Tab icons and the portrait**: they're cut from the mockup. Separate exports would be
  sharper.
- **The "Deed earned" card** (`components/deed-won.tsx`) follows `Example - deed earned.png`
  and is meant to feel like a big deal. The card springs in inside a breathing gold glow, and the
  medal lands with a flash, in its laurels and ribbon. Light rays turn slowly behind it, sparkles
  twinkle around it, gold leaves drift down the card, and a gleam sweeps across Collect. With
  Reduce Motion on, it all stands still. The medal (`components/medal-wreath.tsx`) is placed by the
  mockup's own layout, so the cut laurels and ribbon line up with the ring the app draws.
- **The "Legend ready" card** (`components/news-card.tsx`) is that medal bursting into light on a
  `Celebration`, like a chest or a mine: the deed, the reward waiting, and the way to the Legends
  screen. Several deeds ready at once are listed, each with its medal and reward.
- **The map screen's HUD** follows `Example - map screen.png`, with two changes asked for: the
  walk bar's running shoe (`hud/running-shoe`, drawn by `scripts/generate-hud-art.mjs`) is the button itself, on the bar's right (the mockup has it as a picture on the
  left, beside a Go button), and there's no second shoe button over the map. The top bar on every
  main screen is the portrait over a panel with the Ruler's title and XP, and one strip for the
  five resources; tap a resource for the Treasury (`components/treasury-card.tsx`: each one
  against what the Treasury holds, and what arrives each day). Under it on the map: today's walk,
  the land held, and the Mist (tap to change). Testers asked for more map, so the walk bar closes
  to a slim Activity tab (today's km and the chests left) on the left, with the shoe as a round
  button of its own on the right, under the map buttons; it pulses while it tracks. Tap the tab or
  swipe it up for the full panel, with the shoe back beside the title: today's walk, the week's
  next goal, the detours, and the lairs. The open panel
  takes the map buttons' room and never goes past the tab bar; a longer list scrolls. Tapping a
  detour closes the panel and flies the map to its chest (from the Mage Guild's Lure it opens the
  chest's card), and tapping a lair opens its card.
- **The castle's panel** (`components/castle-card.tsx`): tap the castle on the map, or its button,
  which flies there. One row of picture buttons: Send a scout (with a Watchtower), Reclaim land,
  Cast a spell (Scry and Ward, the ones known; with only one, its own button) and Move
  castle. It stays low, taking the map buttons' room, so the castle stays in view above it. These
  are only here on the map, not in Activity. A mine, a chest or a lair over the castle wins the tap,
  and while the map waits for a spot the castle doesn't take taps. The hero never does, standing
  on what the player walked to.

## The kingdom scene

`mobile/src/lib/kingdomScene.ts` places every building on the painting (`SPOTS`, in the
painting's pixels) and decides what each spot shows. `mobile/src/components/kingdom-scene.tsx`
draws it.

| Spot | Building | Unlocks at Ruler level |
| --- | --- | --- |
| The castle on the hill (painted) | Keep | 1 |
| The gate (painted) | Walls | 1 |
| Top left, under the Keep | Treasury | 1 |
| Middle left | Barracks | 1 |
| Lower middle, above the pond | Tavern | 3 |
| The round plot by the gate | Watchtower | 3 |
| Right, by the wall | Stable | 5 |
| Top right | Mage Guild | 5 |
| Right of the stairs | Trading Post | 5 |
| Lower right | Cartographers' Guild | 15 |
| Far top right | Archery Range | 3 |
| In the sky, right of the Keep | Order of the Dawn | 25 |
| The compass square in the middle of town | Grail Wonder | 30 |

What a spot shows:

- **A gold +** on an empty plot that can be built. It glows, breathes and bobs only while it can
  be built right now; otherwise it's still and dimmed.
- **The building and its level** once built, with a pulsing gold ▲ when the next level can be
  built right now.
- **A grey lock** with "Lv N" until the Ruler reaches that level. Every building can be built
  once it's reached.

The Order of the Dawn floats (`floats` in `SPOTS`): once built, it drifts slowly up and down, and
stays still with Reduce Motion on. Until then its chapel shows faintly behind the lock or the +, so
the marker doesn't hang in an empty sky. It has a painting for each of its 3 levels; the Grail has
one level and one painting. The white of the level 3 halo reaches past its ring, so
`cut-ui-assets.mjs` fades it out by its shape (`HALO`) instead of cutting it.

### Building and unit screens (the standard design)

Two painted templates set the standard look. `UI Assets/Example - building screen.png` and
`Example - unit screen.png` show them filled in; the icons are cut from those examples
(`mobile/scripts/cut-ui-assets.mjs`).

**Building screen** (`Template - building screen.png`, `mobile/src/components/combat-building-screen.tsx`),
used for every building, from the Keep to the Grail Wonder, so every plot opens the same way.
From the top:

- the building on the plaza (the Walls: their gate, cut from the kingdom painting);
- its name on the plate, and `Lv 2 → Lv 3` (or `MAX`, `Empty → Lv 1`, `Locked · Ruler 7`);
- what it does now → next, by the octagon icon: units a week, Walls defense, Watchtower offers
  and surge defense, the Stable's bike strip, the Mage Guild's spells;
- the cost, with every resource it needs and the XP, then Build or Upgrade, greyed out when it can't
  be done;
- why not, in gold, and a line on what the building does;
- rows below: the units it trains (portrait, Attack, Defense, how many you own, what's ready), each
  opening the unit's screen, or for the Walls, this Sunday's surge.

The template is cut in three: the top down to just below Upgrade, a plain strip that stretches to
hold however many rows there are (and at least to the bottom of the screen, so the frame always
reaches it), and the frame's bottom. Behind it is the template's own navy, so there's no seam.

**Unit screen** (`Template - unit screen.png`, `mobile/src/components/unit-screen.tsx`): the
portrait filling its gold frame with the tier (I or II) on the frame's shield, the name with the unit's
crest beside it, the type on the gold ribbon, Attack and Defense, the Total
Defense the unit gives you, a line on the parchment about what this tier is good for ([words.md](words.md)), this
week's recruits and when more arrive, a −/count/+/MAX stepper, and Recruit with its gold cost.
Once Tier II is open and Tier I units are home, a switch under the stepper turns it to upgrading
them, with the price difference on the button.
Back sits above the frame. The template scales to the phone's width (or height, on short
screens); a tall phone's extra height is shared out between its sections by stretching thin
strips of the plain bands between them, so the frame always reaches the bottom. The portrait
fills the frame's whole opening, and the frame with its laurels and shield is drawn over it
(`unit-frame`, clear inside). Attack, Defense and the garrison power keep their size whatever
the phone's text size, as their painted boxes can't grow.


### Unit art

`UI Assets/Unit - Pikeman.png`, `- Archer`, `- Knight`, `- Battlemage` and `- Angel` are tier 1;
`pikeman tier 2.png`, `archer`, `Knight`, `mage` and `angel tier 2.png` are tier 2, and the same
names with `tier 3` are tier 3. Most have transparent backgrounds. The tier 2 Angel and four of the
tier 3 paintings came on black: the script clears it (`cutBlack`), and repaints the light of the
tier 2 Angel's staff. `mobile/scripts/cut-unit-art.mjs` cuts each one four ways
(`units/<unit>-*` for tier 1, `units/<unit>-2-*` and `-3-*` for the others), the first three over the same sky and
castles from the kingdom painting, so every unit looks alike everywhere:

- **portrait** (as much of the figure as fills the frame): the unit screen's gold frame;
- **thumb** (head and shoulders): the building screens' "Units" rows, in a gold frame;
- **card** (wider): the picture on the unit's Army tab card, 12% brighter, as the card sits small
  on dark navy;
- **crest**: the shield beside the unit's name, with its weapon or mount cut from its painting:
  crossed pikes, a bow, the warhorse and the burning staff (tier 2: the halberd, the gilded bow,
  the armored horse and the caged flame; tier 3: the lion shield, a gilded bow, the horse in full
  plate and the crowned ward). The Angel's is drawn instead, as divine power: a gold
  eight-pointed star with a shining heart, white wings rising from it, a halo and rays of light
  (tier 2: more rays, longer wings and a second star behind the first; tier 3: more again, and a
  second halo).

`mobile/src/components/unit-art.ts` picks a unit's pictures by tier (`unitArt(unit, tier)`,
`troopArt(troop)`). The app shows a unit at the tier it recruits at: Tiers II and III once the building
and Ruler levels open them ([The kingdom](kingdom.md#tiers)). Lists of an army's units (sending a
march) show each tier with its own picture.

The crop boxes are in `UNITS` in the script, which can redo only some units
(`node scripts/cut-unit-art.mjs pikeman-3`). The fifth unit line is the Angels, trained at the
Order of the Dawn. The economy sheet called them Dragons (Dragon Roost) until the Angel art
arrived; migration `20261201032900_angels.sql` renames any saved rows.

### Unit cards and recruiting

Every unit's Army tab card uses the same frame, drawn in code
(`mobile/src/components/unit-card.tsx`): its picture with how many you own in the corner, the
name on a ribbon, the type, Attack and Defense, and a footer line: how many are ready to recruit,
or what unlocks the unit ("🔒 Needs Archery Range", "🔒 Stable Lv 3 · soon"), and how many can be
upgraded. Attack and Defense are the stats of the tier the unit recruits at, from the Units sheet,
with the tier on a pip in the corner; Power, which counts in surges, isn't
on the card. The painted `UI Assets/Unit card - Pikeman.png` isn't used: every unit looks the
same.

**Where units are recruited:** on the unit's screen, and only there, so there's one buy button
with one set of rules. Two places open it:

- **The building that trains it**, under "Units": the units it trains, with what you
  have and what's ready.
- **The Army tab**: your whole collection as cards, and your garrison's power against Sunday's
  surge.

**Where units train:** each unit at its own building. Pikemen at the Barracks (level 1),
Archers at the Archery Range (level 1), Knights at the Stable (level 3), Battlemages at the Mage
Guild (level 5) and Angels at the Order of the Dawn. The Archery Range opens at Ruler level 3 and the
Trading Post at Ruler level 5, earlier than the design document's 7, so both come early. A
building can't be a higher level than the Keep, so Knights come at about Ruler 7 and Battlemages
at about Ruler 13.

### The lair screens

The camp card (`components/camp-card.tsx`) follows `Example - lair card.png` and the battle
report (`components/march-report.tsx`) follows `Example - lair victory.png`, as directions rather
than rules; what the concepts crossed out in black ink is left out. `scripts/cut-lair-art.mjs`
cuts their art into `assets/lair/`, fading each picture's edges into the cards' navy; the pieces
the screens share (the name plate with pointed ends, gold-lined section titles, the ✕ in a gold
ring, the Attack-against-Defense panel with the VS shield, the frame) are in
`components/lair-ui.tsx`.

- **The camp card**: the painting with a ✕ to close it, the lair's name on a maroon plate, where
  it is and how far, the monsters in large gold-ringed portraits, the Defense, and the army picker
  in boxed rows. What a lair could hide stays under the hood: the guesses only widen the Defense
  range ("34–85") and shape the odds, and once a Watchtower sees the truth the card names it with
  its loot. Once units are picked the panel turns green when they'd win (red when not) and says
  the odds ("You'd probably win."), then March out.
- **The battle report** moves like the "Deed earned" card, with its light, sparkles and gold
  leaf. On a win the card springs in inside a breathing gold glow, the painting lands with a
  flash over the ribbon, light turns over the lair and sparkles twinkle around it, the words rise,
  the spoils pop in one by one above the chest, gold drifts down the card, and a gleam sweeps
  across Claim Spoils. A small badge says how it went: Clean Victory (no one fell), Hard-won
  Victory, or that the player led the charge. A defeat or a trap shows the plain painting dimmed,
  under a maroon plate, in a red glow; reclaimed land has no lair, so it shows
  the valley clear again (`cards/reclaimed`). With Reduce Motion on, it all stands still.

### Detour caches

A detour offer shows on the map as a treasure chest half buried in a mound of grass and earth
(`map/cache-*`, made by `mobile/scripts/cut-ui-assets.mjs`). There's no chest painting of its
own, so the script traces the open chest from Treasury 3, sinks its base into a drawn mound, and
adds a glow and a few spilled riches in the cache's color: gold coins for a supply cache, blue
crystals for a crystal vein, pink gems for a gem cache. A collected cache turns grey, fades and
shows a check mark. Under each chest, a dark brown tag with a gold rim (`map/cache-tag`, drawn by
`scripts/generate-map-paint.mjs`) shows the minutes it adds, "+5 min". The chest is small in its painting (about 110 px), so a dedicated chest
painting, saved as `UI Assets/Cache - chest.png`, would make it sharper.

Tapping one opens the cache card (`mobile/src/components/cache-card.tsx`), after
`Example - chest card.png` and in the lair cards' style: the overgrown chest painting with a ✕,
the chest's name on a navy plate (Hidden, Crystal or Jeweled Chest), where it is and the minutes it
adds, a line of lore, what's inside as gold-rimmed tiles with the XP, a blue "Walk within 30 m to
open" button (it closes the card) over the time it lasts until, and the Lure when the Mage Guild
can cast it. It springs in inside a glow of the cache's color, light breathes over the chest's
seam, sparkles twinkle and motes drift up, the rewards pop in and a gleam sweeps the button; Reduce
Motion keeps it still. Once collected the painting dims and the card says it's in the treasury.

### The Ruler screen

Tapping the portrait in the top bar opens the Ruler screen (`mobile/src/app/ruler.tsx`), as the
design document's top bar describes. At the top, the hero standing on the castle terrace, the
level shield, "<name> the <title>", XP to the next level and the hero's gift. Then what matters
today, then what's built, then what's coming, each block on the same navy card:

- **Today's walk**, with a compass by its name.
- **This Sunday's surge**: the Mist's strength against your walls, and whether they hold.
- **Your kingdom** over the castle view, the Keep on its hill above the Keep level, buildings,
  garrison and territory.
- **The treasury** by a heap of gold, against its caps.
- **Next unlocks**, last and plain: the next three Ruler levels that unlock something (buildings,
  units, mines, the Keep's levels; `mobile/src/lib/ruler.ts`).

### Celebrations

A reward earned out in the world gets the battle report's fanfare
(`components/celebration.tsx`): the card springs in with a glow breathing around it, its picture
bursts into turning light and sparkles with the sound and the buzz on the same beat, the words
rise, the rewards pop in one by one, gold drifts down, and a gleam crosses the button. With Reduce
Motion on, it all stands still, finished.

- **A chest opened**: the overgrown chest rattles for a second, then bursts open on its gold. The
  title plate and the glow take the cache's color.
- **A mine captured**: its painting lands in the light, with its first yield and what it pays
  each day.
- **A weekend boss beaten**: the boss shakes and fades behind the light while its piece of the
  artifact flies into the medallion.
- **An artifact merged**: its three pieces draw together and burst into the whole medallion, with
  its stars.
- **A Ruler level** (`components/level-up-card.tsx`): the player's hero under their new level on a
  shield, and what it brings within reach, or the next level that unlocks something. It comes after
  every other card, on the map or in the kingdom, once for each level (`hooks/use-level-ups.ts`);
  several levels at once share one card. The level a phone first sees isn't news.

### Card scenes

Every card that opens over a screen starts with a painting of what it's about, never a plain color
or an emoji. `scripts/paint-card-art.mjs` composes them from the paintings in `UI Assets/`
(characters, buildings and resources standing in the castle's landscapes, at day, dusk or night)
into `assets/cards/`, 1080 × 480, fading into the cards' navy where the name plate sits.
`components/card-scene.tsx` shows them: `CardScene` as a card's top, `SceneBehind` behind something
that has its own picture. When something worked, the painting flashes and sparkles; when it didn't,
it darkens to red.

| Scene | Cards |
| --- | --- |
| `gold`, `wood`, `stone`, `crystal`, `gems` | A trade, by what it gives; `gold` is the Treasury too |
| `lure`, `scry`, `ward`, `rally`, `farSight` | Each spell: the hidden chest, the seeing orb, the Warden's shield, the Warlord's call, the Seer |
| `castle` | Moving the castle |
| `kingdom` | Saving, opening or leaving a kingdom with an email |
| `friends` | Invites, friendships, a new code |
| `boss` | The question about reminders |
| `guide` | Skipping the first steps |
| `trouble` | Something went wrong: the Goblin Trickster is to blame |
| `scout` | Sending a scout |
| `mist` | The Mist's card, with the surge |
| `lost`, `reclaimed` | The same valley half under the Mist, and won back |
| `valley`, `night` | Behind a new mine, a building raised, a new look; a Legend, a unit's new tier, an artifact |

### Loading

The phone's own splash shows the app icon's king in a round gold frame on navy
(`images/splash-icon`): Android cuts that picture to a circle, which used to chop the square icon's
sides. It's part of the native app, so changing it needs a new build ([deploy.md](deploy.md)).

Then the game's own loading screen takes over without a gap (`components/loading-screen.tsx`):
three heroes on the castle's terrace, the game's name, a bar and a tip. It's up for at least
1.4 seconds, until the Ruler is known and the map has drawn, and for 7 seconds at most. Nothing
opens on the map until it's gone (`hooks/use-loading.ts`).

### Asking before something is spent

A spell, a trade or moving the castle opens a card in the game's frame, never the phone's own pop-up
(`components/dialog-card.tsx`): a painting of what it's about, its name on a plate, what it does, and
what it costs beside what the player has, in red when it's short. The same card then turns into
what came of it. The words are in `mobile/src/lib/powerDialogs.ts`.

### Pictures on the reminders

Each reminder carries a painting, 512 px square (`assets/notifications/`, from
`scripts/paint-notification-art.mjs`): a boss's face in red light, all four for one that isn't known
yet, the overgrown chest in gold light, the lair, or the castle. They have to read at about 48 dp, so
each is one thing that fills the square ([reminders](reminders.md)).

### Markers on the map

Chests, lairs and mines each get their own light under the painting, so they read apart at a
glance over the Mist and the land (`components/map-layers.tsx`):

- **A chest** glows in its cache's color (gold supplies, blue crystal, pink gems) and pulses
  quickly, about once a second. Collected chests don't glow.
- **A lair** has red light at the front of its base (`map/camp-*-glow`, from
  `scripts/generate-map-paint.mjs`), like the mines' gold, and pulses slowly, about every 2 seconds.
  Defeated lairs don't.
- **A mine** stands in gold light along the front of its base, like the castle's ring cut in
  half, and flies the player's flag: a banner in their kingdom color ([my-look.md](my-look.md)), navy to
  begin with, quilted and edged in gold braid, with the mine's resource on it (`scripts/generate-look-art.mjs`).
  Glow and flag grow and turn with the mine. Zoomed out, it sits on a soft gold beacon.
- **The castle** has the player's banner beside it, in their color with their emblem
  (`assets/look/`), and so do friends' castles.
- **A weekend boss** is its face in a spiked red ring, pointing at its place. It appears on Thursday, faint, with
  "Saturday" under it, until the weekend; then it glows red and pulses like a lair, with its name.
- **A mine still under the Mist** doesn't show its painting. A gold "?" bobs over the spot, on a
  glow that breathes with it (`MysteryLayer`), inviting a walk there to find out what it is.

The pulses are paint transitions the map runs natively; JS only flips the target.

### Today's walk and the land

Two pills under the top bar say how far the player walked today and how much land they hold. A tap
on the land switches it between acres and square kilometers, here and everywhere else in the app
(`hooks/use-land-unit.ts`); Settings has the same switch.

### Compass and zooming out

A compass in the game's navy and gold sits at the bottom right of the map, just above the walk bar
(`components/map-compass.tsx`, drawn by `scripts/generate-hud-art.mjs`). Its star's red point
always points north, it turns as the map
turns, and a tap turns the map back to north. Under it: Recenter (a crosshair, once you've moved
off yourself) and the Castle button (`ui/icon-castle`), which flies the map to your castle.

The map zooms out and pans freely. Zoomed out past the painting (zoom 14.5), the Legend map
fades into the painted land under it, and no painted tiles are asked for.

### The map, zoomed out

Under the painted tiles lies painted land at every zoom (`components/painted-land-layer.tsx`):
meadow everywhere, with woods, fields, towns, water, streams, roads and paths drawn from
the street map's own data in the painting's colors and soft textures (`overlays/land-*`,
`scripts/generate-map-paint.mjs`). It costs no extra downloads: it reads the street map's
vector tiles. So zoomed out, and on ground the painter hasn't reached yet, the kingdom keeps a
painted look instead of turning to plain parchment. The parchment over the street map is only
for a build without the Legend map.

### Home on the map

Home shows as the Keep's painting at its level (Castle 1–3, `map/home-castle-*`) with a "Home"
label, standing in a ring of gold light around its base that slowly brightens and dims
(`map/home-castle-*-glow`). The castle
and the painted mines are part of the map: from street zoom (16) they double in size with each
zoom level, like the streets, up to zoom 19. Zoomed out they stay markers big enough to spot (the
castle about 40 dp across at zoom 14), each on a soft gold beacon that fades away by street zoom.
They turn with the map when it's rotated, and stand upright when it's tilted. The
map's paintings are cut at full resolution so they stay sharp that large. Home is where the server
already puts it (`private.home_cell`): the stored home, or until there is one, the first
ground the player claimed. That's where their first walk started, which for most players is
their front door. The rest move it ([kingdom.md](kingdom.md#moving-the-castle)).

### Friends on the map

A friend's land is a light wash in their own color with a dashed border, over the Mist, and their
castle is the same Keep painting at their Keep's level, on a disc of that color instead of the gold
ring, with their name. The colors, and what friends see, are in
[friends.md](friends.md#on-the-map).

### The hero on the map

The player is a hero on the map, not a blue dot (`components/hero-map-marker.tsx`): a man or a
woman, like the Ruler they picked (`heroLook` in `lib/heroes.ts`), the man until they've picked one.
They stand on a glowing compass circle whose center is the player's location, their feet on it:

- **Standing**, they breathe and their cape stirs (the idle frames, 4 a second), and the circle's glow
  slowly brightens and dims, about every 2.6 seconds.
- **Walking**, they walk (9 frames a second) and glide from fix to fix; the circle glows a little
  brighter. **Running** (from 9.4 km/h) plays the same walk faster, 13 frames a second.
- They face the way the player moves across the screen, mirrored to walk left, and keep facing
  that way when the player stops.
- They're always on top, upright when the map turns, and the same size at every zoom (54 dp tall,
  the circle 36 dp wide). The Debug screen changes both sizes, and can show the phone's own dot
  under them to compare.
- With Reduce Motion on, they stand still on a still circle; they still move to where the player is.

The phone's GPS wanders a few meters even lying on a table, so whether they walk comes from
`lib/heroMotion.ts`, not from every fix: the phone's own speed where it gives one, the steady
distance over 5 seconds where it doesn't, and walking only after the pace holds for 1.5 seconds
(stopping after 3 seconds slow, or 6 without a fix). They use the follow camera's fixes
(`lib/liveLocation.ts`), so they ask the phone for nothing more. They only draw: the land and the
pay still come from the walk tracking and the server.

The paintings have the ring painted under their feet, so `scripts/cut-hero-marker.mjs` cuts it out of
every frame: everything in the ring goes but the shoes and legs, traced per frame, and the
standing frames' white haze (his) and grey backdrop (hers) go too. The new circle lies in the same place, so the bits of the
old ring right at the soles vanish into it. Each strip's frames are lined up on the ring's center
and cut to one box with the feet on its center line, so mirroring keeps them in place. Another
look is two more sheets of the same kind, with its shoes traced in the script (`LOOKS`), and its
strips in the marker (`STRIPS`).

### Mine cards

Tapping a mine on the map opens its card (`mobile/src/components/building-card.tsx`), a pop-up like
the others (buildings in the kingdom open the building screen instead):

- **The painting:** the meadow in the kingdom painting's lower right, softly blurred, with the
  mine's art in front.
- **Its name on a plate**, and under it whose it is and the level step: `Yours · Lv 2 → Lv 3`.
- **What it does**, and what it produces a day.
- **The next level:** the cost with the resource pictures (red when short) and the XP.
- **The main button**, greyed out with the reason underneath when it can't be done yet.

On the map, mines show their painting instead of a placeholder badge. The mine cards
(`mobile/src/components/mine-card.tsx`, `mobile/src/lib/mines.ts`) take their costs and daily
output from the rules.

Only what the player can act on right now moves, so the scene points at the next step without
nagging. One shared animation drives every marker on the native thread. It stops while the
Kingdom tab is hidden and with the phone's Reduce Motion setting. Every spot is a button of at
least 48 dp with a spoken label.
