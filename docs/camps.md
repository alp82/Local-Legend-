# Mist camps and marches

Enemies camp in the Mist around the player's realm. The player sends units
from the garrison to raid them: the army marches there in real time, fights
on arrival (a calculation, no fight on screen), and the survivors march home
with the loot. It gives the army something to do between Sunday surges, and a
real decision: units out on a march don't defend against the surge.

The SQL lives in `supabase/migrations/*_mist_camps.sql`, and the tests in
`supabase/tests/camps_test.sql`. The app shows camps on the map
(`mobile/src/components/map-layers.tsx`), the camp card with the army picker
(`components/camp-card.tsx`), and the battle report (`components/march-report.tsx`).

The server is the authority for every camp, march, and battle. The app
previews a march with the same formulas (`mobile/src/lib/army.ts`) and shows
what the server returns.

## Camps

Every camp is a monster lair: a cave under a horned skull (`UI Assets/Camp -
Monster lair.png`). On the map, the bigger the camp, the bigger the lair
(raiders 42 dp, a warband 50 dp, a stronghold 58 dp), grey once defeated. The
camp card shows who lives there, cut from `UI Assets/Camp - Lair monsters.png`:

| Camp | Who lives here |
| ---- | -------------- |
| Mist raiders | Goblin Trickster, Rhino Brute |
| Monster warband | Goblin Trickster, Rhino Brute, Storm Shaman |
| Mist stronghold | Goblin Trickster, Rhino Brute, Storm Shaman, Stone Elder |

The monsters are for show: a camp's Defense and loot come from its tier, as
below.

Each game week (Monday 4 a.m. to Monday 4 a.m.), up to three camps appear,
one of each tier:

| Tier | Camp | Distance from home | Defense at Keep 1 | Loot at Keep 1 |
| ---- | ---- | ------------------ | ----------------- | -------------- |
| 1 | Mist raiders | 300 to 900 m | 45 | 400 gold, 5 wood, 5 stone, 40 XP |
| 2 | Monster warband | 700 m to 1.6 km | 150 | 900 gold, 12 wood, 12 stone, 1 crystal, 90 XP |
| 3 | Mist stronghold | 1.2 to 2.5 km | 400 | 2,000 gold, 25 wood, 25 stone, 3 crystal, 1 gem, 200 XP |

- **Where.** Camps stand at the same public, walkable spots detour offers use
  (landmarks, parks, squares, and footways; see [Detours](detours.md)), on
  land the player hasn't claimed: under the Mist. Two camps of the same week
  stand at least 250 m apart. Among the spots that fit, a per-player,
  per-week hash picks one, so camps differ between players and weeks. A tier
  with no spot that fits has no camp that week, and a player without a home
  (no land yet) has none.
- **When.** Camps are placed the first time the app asks in a week
  (`get_kingdom` or `get_army`), from the Keep level at that moment. They
  stay all week; a defeated camp stays on the map, grey, until Monday.
- **Strength.** Defense × (1 + 0.4 × (Keep level − 1)), and loot ×
  (1 + 0.25 × (Keep level − 1)): a stronger kingdom draws stronger camps, for
  better spoils. Gold is rounded to tens.

## Marches

- **Sending.** The player picks how many of each unit to send. They leave the
  garrison at once. One army can be out at a time, and a defeated camp can't
  be raided again.
- **Speed.** The army marches at its slowest unit's speed: 4 km/h for
  Pikemen, Archers and Battlemages, 8 km/h for Knights, 12 km/h for Angels.
  The march back takes as long. 800 m takes 12 minutes each way.
- **The fight.** On arrival, the army's Attack (each unit's Attack times how
  many go) against the camp's Defense. Attack ≥ Defense wins.
  - **A win** pays the loot (Treasury caps apply) and defeats the camp. Each
    unit sent loses 0.25 × (Defense ÷ Attack)² of its number, at least 3% and
    at most 25%, rounded down: the more the army outnumbers the camp, the
    fewer fall.
  - **A defeat** pays nothing and loses 35% of each unit sent. The camp
    stands.
  - **Archers are never lost** (the design document's "From the walls").
- **Leading the charge.** If the player walks within 100 m of the camp
  between the march's departure and its arrival, the army fights with +25%
  Attack. Routine players can raid from home; walkers raid better.
- **Coming home.** The survivors rejoin the garrison when the march back
  ends.

Nothing runs in the background. A march is settled (fought, then brought
home) by the next call that looks at the kingdom: `get_kingdom`, `get_army`,
`build_building`, `recruit_units`, or `send_army`. The loot is paid once per
march (`economy_ledger` reason `camp`, unique per march).

## Reclaiming land

Land the player never walked stays walking-only: that's the game's promise.
The army may reclaim only two kinds of fog, within 150 m of a spot the player
picks on the map (`supabase/migrations/*_army_reclaim.sql`, tests in
`supabase/tests/reclaim_test.sql`):

- **Lost land:** cells a surge took (`surge_lost_cells`) that aren't claimed
  again yet. The player walked them once.
- **Fenced-in pockets:** unclaimed cells completely enclosed by the player's
  own land, like a courtyard, a private garden, a rail yard or a pond, which
  nobody can or should walk. The server finds them with a flood fill over the
  unclaimed cells of a square window around the spot (150 m + 60 m), starting
  from the window's edge: a cell the fill can't reach is fenced in. A pocket
  too big for the window counts as open Mist and has to be walked.

Open Mist next to the land is never reclaimable.

- **Cost:** 3 Attack for every cell. A march that's too weak can't be sent.
- **The march:** like a raid, from home to the spot and back, at the slowest
  unit's speed, and one army out at a time. Units out don't defend in a surge.
  Walking within 100 m of the spot during the march leads the charge (+25%).
- **On arrival:** the cells still unclaimed (the player may have walked some)
  become the player's again (`claimed_cells`, claimed at the arrival time). The
  Mist fights back: 5% of each unit sent falls, never Archers.
- **No rewards:** reclaiming pays no walking resources or XP. Only the land
  comes back.

In the app, the **⚑ Reclaim** button on the map turns the next tap into a
spot: the cells that can be reclaimed light up in gold, a panel says how many
(fenced-in and lost) and the Attack they need, or why nothing can be
reclaimed there, and **Choose the army** opens the army picker.

| Function | What it does |
| -------- | ------------ |
| `preview_reclaim(p_lat, p_lng)` | `{cells, lost, pocket, required, distanceM, radiusM}` for a spot. |
| `send_reclaim(p_lat, p_lng, p_units, p_request_id)` | Sends the army, once per request id. Failures: `no_home`, `nothing_to_reclaim`, `army_away`, `no_units`, `not_enough_units`, `too_weak`. |

The radius (150 m), window margin (60 m), Attack per cell (3) and loss (5%)
are placeholders in `private.reclaim_settings()`.

## Marches and the surge

Units on a march aren't in `player_garrison`, so the surge doesn't count them.
Before resolving a week, the surge first settles the player's marches up to
the moment the surge was due: an army that came home before Sunday night's
surge defends, and one still out doesn't, even when the surge is resolved
later by the job or the next call.

## In the app

- **The map** shows the week's camps with their Defense, grey once defeated.
  While an army is out, a dashed blue line runs from home to its camp, the
  army's badge moves along it, and a pill says where it is and how long is
  left. The army is loaded again when its leg ends, so the battle report
  shows as soon as the server has fought.
- **The camp card** shows the camp, where it is and how far, its Defense and
  spoils, and the army picker: units with −, +, and All, Attack against
  Defense, the expected outcome and losses, whether leading the charge would
  turn a defeat into a win, and the march time.
- **The battle report** shows once per march: victory or defeat, Attack
  against Defense, whether the player led the charge, who was sent, who fell,
  the spoils, and when the survivors are home.
- **The Army tab** says which units are out on a march.

## API

| Function | What it does |
| -------- | ------------ |
| `get_army()` | Settles marches, places the week's camps, returns `{camps, march, away, rules, garrison}`. |
| `send_army(p_camp, p_units, p_request_id)` | Sends `{unit: count}` against a camp, once per request id. Returns `{ok, march}` or `{ok: false, reason}` (`no_camp`, `camp_defeated`, `army_away`, `no_units`, `not_enough_units`), with the army, economy and kingdom. |
| `get_kingdom()` | Now also settles marches, places camps, and returns `army`. |

## Values the sheet doesn't give

Every number on this page is a placeholder in `private.camp_settings()`,
until the economy sheet has a camps table: the tiers (distance, Defense,
loot), the Keep growth (0.4 and 0.25), the spot kinds, the 250 m spacing, the
unit speeds, the loss formula (0.25, 3%, 25%), the 35% defeat loss, the units
never lost, and the lead radius (100 m) and bonus (25%).

## Not done yet

- Scouts from the Watchtower find camps: see [Scouts](scouts.md). A warband
  or stronghold shows only once found.
- More than one army out at a time.
- Gold Mine conquest, which can share marches and battles.
