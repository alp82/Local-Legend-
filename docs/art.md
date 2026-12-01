# Art: from UI Assets to the game

The painted art lives in `UI Assets/`. `mobile/scripts/cut-ui-assets.mjs` removes the white
backgrounds and writes the app-sized copies (1x, 2x and 3x) to `mobile/assets/`. After you add or
change a file in `UI Assets/`, run it from `mobile/`:

```bash
node scripts/cut-ui-assets.mjs
```

Only art the code uses ships in the app. Unused files in `mobile/assets/` cost nothing on phones.

## Where each file goes

The art and the design document don't always use the same names. The game's names win, so the
code and the design document stay consistent.

| File in UI Assets | In the game | App file | Used now |
| --- | --- | --- | --- |
| Inside castle view - clean | **The kingdom scene**, with a spot for every building | `kingdom/scene.jpg` | Kingdom screen |
| Castle 1–3 | **Keep**, looks for levels 1–4, 5–7 and 8–10. The scene paints the Keep on its hill, so this art shows in the Keep's sheet | `kingdom/keep-*` | Keep's sheet |
| Barracks 1–3 | **Barracks** (Pikemen) | `kingdom/barracks-*` | Kingdom scene |
| Treasury 1–3 | **Treasury** (storage caps, Ruler 1) | `kingdom/treasury-*` | Kingdom scene |
| Mage guilde 1–3 | **Mage Guild** (spells, Ruler 5) | `kingdom/mage-guild-*` | Its card; on its plot once it can be built |
| Trading 1–3 | **Trading Post** (trades, Ruler 10) | `kingdom/trading-post-*` | Its card; on its plot once it can be built |
| Cartographer guild 1–3 | **Cartographers' Guild** (wider walking strip, Ruler 15) | `kingdom/cartographers-guild-*` | Its card; on its plot once it can be built |
| Archery 1–3 | **Archery Range** (Archers, Ruler 7) | `kingdom/archery-range-*` | Kingdom scene |
| Stables 1–3 | **Stable** (bike strip, Ruler 5) | `kingdom/stable-*` | Once it can be built |
| Fantasy Tavern 1–3 | **Tavern** (richer offers, Ruler 3) | `kingdom/tavern-*` | Once it can be built |
| Watchtower 1–3 | **Watchtower** (offers a day, surge warning, Ruler 3) | `kingdom/watchtower-*` | Once it can be built |
| Gold Mine Upgrade Progression 1–3 | **Gold Mine**, conquered on the map | `map/gold-mine-*` | Not yet |
| Stone mine 1–3 | **Quarry** (stone), claimed by walking | `map/quarry-*` | Not yet |
| Sawmill 1–3 | **Sawmill** (wood), claimed by walking | `map/sawmill-*` | Not yet |
| Crystals mine 1 | **Crystal vein**: the map marker for a crystal detour offer | `map/crystal-vein` | Not yet |
| Gems mine 1 | **Gem vein**: the map marker for a gem detour offer | `map/gem-vein` | Not yet |
| Resources: gold, wood, stone, crystals, gems | Resource icons | `ui/resource-*` | Top bar |
| Inside castle view (both mockups) | The reference for the interface style | `ui/tab-*`, `ui/ruler-portrait` | Tab bar, top bar |

Tiers: buildings have 3 looks but up to 10 levels. `artTier` in `mobile/src/lib/kingdom.ts`
picks the look from the level.

## Decisions

### Four tabs: Map, Kingdom, Army, Chronicle

The mockup has five tabs: Map, Army, Kingdom, Battle, Store. The app uses the design document's
four instead, styled like the mockup.

- **No Battle tab.** Units never fight on screen: sieges and conquests are worked out by the
  server, and the results arrive later as a report. What a Battle tab would hold (march orders,
  the army's strength, battle reports) belongs on the Army screen and in the Chronicle.
- **No Store tab.** The design document keeps the store off the map on purpose: you reach it
  from the Kingdom and Chronicle headers, so the game never looks like it's selling while you
  walk. It also protects the promise that walking, not paying, builds your kingdom. There's no
  store yet, so nothing is lost.
- **Chronicle is in.** Monday's surge report, the week's recruits and the season's story land
  there, and that's what brings players back each week. Its icon is the mockup's letters
  button.
- **Order.** Map comes first, because it's the home screen. Kingdom is next, as the evening's
  main stop. Army and Chronicle show as "Soon" until their screens exist.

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

### The Full Mist

The design calls for thick fog you can't see into. The Full Mist is a painted texture of swirling
night clouds in the cool Mist palette, with a few faint gold glints that hint at something under it,
as in the fog of war of the HoMM games. A soft pale edge creeps over the border of walked land, and
mines near the border show through as faint silhouettes. `mobile/scripts/generate-mist-texture.mjs`
paints the seamless tile. Change its `SEED` or palette and run it again to repaint it. Light Mist
stays a flat, see-through tint: it's the design's thinner "seen" fog.

### Art still missing

- **Order of the Dawn**: no painting yet, and no plot: the Archery Range has it. It gets one,
  with the Dawn Gate and the Grail, when the scene grows.
- **Walls**: the wall and gate painted into the scene stand for them. The level shows on the gate.
- **Tab icons and the portrait**: they're cut from the mockup. Separate exports would be
  sharper.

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
| Right of the stairs | Trading Post | 10 |
| Lower right | Cartographers' Guild | 15 |
| Far top right | Archery Range | 7 |

What a spot shows:

- **A gold +** on an empty plot that can be built. It glows, breathes and bobs only while it can
  be built right now; otherwise it's still and dimmed.
- **The building and its level** once built, with a pulsing gold ▲ when the next level can be
  built right now.
- **A grey lock** with "Lv N" until the Ruler reaches that level, or "Soon" when the game
  can't build that building yet (Watchtower, Tavern and the later ones need server support
  first).

### Building and unit screens (the standard design)

Two painted templates set the standard look. `UI Assets/Example - building screen.png` and
`Example - unit screen.png` show them filled in; the icons and the Pikeman's framed portrait are
cut from those examples (`mobile/scripts/cut-ui-assets.mjs`).

**Building screen** (`Template - building screen.png`, `mobile/src/components/combat-building-screen.tsx`),
used for the buildings that fight the Mist: the Barracks, the Archery Range, the Walls and the
Watchtower. From the top:

- the building on the plaza (the Walls: their gate, cut from the kingdom painting);
- its name on the plate, and `Lv 2 → Lv 3` (or `MAX`, `Empty → Lv 1`, `Locked · Ruler 7`);
- what it does now → next, by the octagon icon: units a week, Walls defense, Watchtower offers
  and surge defense;
- the cost, with every resource it needs and the XP, then Upgrade (greyed out with the reason
  under it);
- rows below: the units it trains (portrait, power, how many you have, what's ready), each
  opening the unit's screen, or for the Walls, this Sunday's surge.

The template is cut in three: the top down to just below Upgrade, a plain strip that stretches to
hold however many rows there are, and the frame's bottom.

**Unit screen** (`Template - unit screen.png`, `mobile/src/components/unit-screen.tsx`): the
portrait in its gold frame, the name and emblem, the type on the gold ribbon, power and how many
you own, where it's trained, the passive and a joke on the parchment, this week's recruits and when
more arrive, a −/count/+/MAX stepper, and Recruit with its gold cost. A unit without a painted
portrait yet (the Archer) shows its glyph in the frame.

The Treasury keeps its terrace screen (`UI Assets/Building screen - terrace.png`,
`mobile/src/components/building-screen.tsx`); the other buildings keep their popup card.

### Unit art

`UI Assets/Unit - Pikeman.png`, `- Archer`, `- Knight`, `- Battlemage` and `- Angel` (tier 1, transparent
backgrounds) are cut three ways by `mobile/scripts/cut-ui-assets.mjs`, each over the same dimmed
sky and castles from the kingdom painting, so every unit looks alike everywhere:

- **portrait** (head to waist): the unit screen's gold frame, above its laurels and shield;
- **thumb** (head and shoulders): the building screens' "Trained here" rows, in a gold frame;
- **card** (wider): the Army tab's card for a unit without a painted card (Archer, Knight,
  Battlemage, Angel). The Pikeman keeps its painted card.

The crop boxes are in `UNIT_ART` in the script. The fifth unit line is the Angels, trained at the
Dawn Gate, as in the design document. The economy sheet called them Dragons (Dragon Roost) until
the Angel art arrived; migration `20261201032900_angels.sql` renames any saved rows.

### Unit cards and recruiting

Every unit gets a collectible card. `UI Assets/Unit card - Pikeman.png` is the first. The app
(`mobile/src/components/unit-card.tsx`) fills its empty slots: the name on the ribbon, the type
on the gold plaque, power and garrison in the two boxes, and the passive and a joke on the
parchment. Numbers come from the rules, and the type, passive and joke from
`mobile/src/lib/units.ts`. A new unit's card needs only its painting, in the same frame with the
same empty slots, added to `UNIT_CARD_ART`.

**Where units are recruited:** on the unit's screen, and only there, so there's one buy button
with one set of rules. Two places open it:

- **The Barracks and the Archery Range**, under "Trained here": the units they train, with what
  you have and what's ready.
- **The Army tab**: your whole collection as cards, and your garrison's power against Sunday's
  surge.

A unit you can recruit but whose card isn't painted yet (the Archer, for now) gets a card frame
drawn in code with the same slots. Units the server can't recruit yet (Knights, Battlemages,
Angels) show their card with a badge saying what unlocks them.

**Where units train:** Pikemen, Knights and Battlemages at the Barracks (levels 1, 5 and 7),
Archers at the Archery Range (level 1), Angels at the Dawn Gate. The Archery Range is the
design document's own building (section 9): 1,400 gold, 9 wood and 8 stone, three levels, from
Ruler level 7.

### Home on the map

Home shows as the Keep's painting (Castle 1) with a "Home" label. Home is where the server
already puts it (`private.home_cell`): the stored home, or until there is one, the first
ground the player claimed. That's where their first walk started, which for most players is
their front door.

### Building and mine cards

Tapping a building in the kingdom, or a mine on the map, opens its card
(`mobile/src/components/building-card.tsx`), styled after the reference card:

- **The painting:** the kingdom painting zoomed in on the building's own spot, softly blurred,
  with the building's art in front. The Keep and Walls are part of the painting, so their
  cards show it sharp. Mines use the meadow in the painting's lower right.
- **A name plate** with the level step: `Lv. 2 → Lv. 3`, `Build · Lv. 1`,
  `Locked · Ruler Lv. 5`, `Under the Mist`.
- **What it does**, and for mines what they produce a day.
- **The cost** in an inset box with the resource icons (red when short) and the XP.
- **A big Build or Upgrade button**, greyed out with the reason underneath when it can't be
  done yet.

On the map, mines show their painting instead of a placeholder badge. The mine cards
(`mobile/src/components/mine-card.tsx`, `mobile/src/lib/mines.ts`) take their costs and daily
output from the rules. The server can't build mines yet, so their Build button stays off.

Only what the player can act on right now moves, so the scene points at the next step without
nagging. One shared animation drives every marker on the native thread. It stops while the
Kingdom tab is hidden and with the phone's Reduce Motion setting. Every spot is a button of at
least 48 dp with a spoken label.
