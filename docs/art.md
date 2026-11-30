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
| Castle 1–3 | **Keep**, looks for levels 1–4, 5–7 and 8–10 | `kingdom/keep-*` | Kingdom screen |
| Barracks 1–3 | **Barracks** (Pikemen) | `kingdom/barracks-*` | Kingdom screen |
| Archery 1–3 | **Archery Range** (Archers, Ruler 7) | `kingdom/archery-range-*` | Not yet |
| Stables 1–3 | **Stable** (bike strip, Ruler 5) | `kingdom/stable-*` | Not yet |
| Fantasy Tavern 1–3 | **Tavern** (richer offers, Ruler 3) | `kingdom/tavern-*` | Not yet |
| Watchtower 1–3 | **Watchtower** (offers a day, surge warning, Ruler 3) | `kingdom/watchtower-*` | Not yet |
| Gold Mine Upgrade Progression 1–3 | **Gold Mine**, conquered on the map | `map/gold-mine-*` | Not yet |
| Stone mine 1–3 | **Quarry** (stone), claimed by walking | `map/quarry-*` | Not yet |
| Sawmill 1–3 | **Sawmill** (wood), claimed by walking | `map/sawmill-*` | Not yet |
| Crystals mine 1 | **Crystal vein**: the map marker for a crystal detour offer | `map/crystal-vein` | Not yet |
| Gems mine 1 | **Gem vein**: the map marker for a gem detour offer | `map/gem-vein` | Not yet |
| Resources: gold, wood, stone, crystals, gems | Resource icons | `ui/resource-*` | Top bar |
| Inside castle view (both) | The kingdom scene, and the reference for the interface style | `ui/tab-*`, `ui/ruler-portrait` | Tab bar, top bar |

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

- **Treasury**, **Mage Guild** and **Trading Post**: they appear in the castle mockup but have
  no separate files. The kingdom screen shows a plain tile for the Treasury until one exists.
- **Walls**: the wall painted around the kingdom scene can stand for them, with the level
  shown in the building sheet.
- **The kingdom scene**: needs a version of the castle view with only the landscape, without the
  portrait, resource bar, buttons, tab bar or plot markers.
- **Tab icons and the portrait**: they're cut from the mockup. Separate exports would be
  sharper.
