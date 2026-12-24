# Mist camps and marches

Enemies camp in the Mist around the player's realm. The player sends units
from the garrison to raid them: the army marches there in real time, fights
on arrival (a calculation, no fight on screen), and the survivors march home
with the loot. It gives the army something to do between Sunday surges, and a
real decision: units out on a march don't defend against the surge.

The SQL lives in `supabase/migrations/*_mist_camps.sql` (and
`*_daily_lairs.sql`: a lair every day, each hiding a scenario), and the tests in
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
below, and from what the lair hides (see [Scenarios](#scenarios)).

Each game day (4 a.m. to 4 a.m. in the player's time zone), up to three camps
appear, one of each tier:

| Tier | Camp | Distance from home | Defense at Keep 1 | Loot at Keep 1 |
| ---- | ---- | ------------------ | ----------------- | -------------- |
| 1 | Mist raiders | 300 to 900 m | 25 | 80 gold, 2 wood, 2 stone, 15 XP |
| 2 | Monster warband | 700 m to 1.6 km | 120 | 200 gold, 4 wood, 4 stone, 1 crystal, 35 XP |
| 3 | Mist stronghold | 1.2 to 2.5 km | 350 | 500 gold, 8 wood, 8 stone, 2 crystal, 1 gem, 80 XP |

The balance pass set these (see [Balance](balance.md)): daily lairs used to pay
more than half of all gold.

- **Where.** Camps stand at the same public, walkable spots detour offers use
  (landmarks, parks, squares, and footways; see [Detours](detours.md)), on
  land the player hasn't claimed: under the Mist. Two camps of the same day
  stand at least 250 m apart. Among the spots that fit, a per-player,
  per-day hash picks one, so camps differ between players and days. A tier
  with no spot that fits has no camp that day, and a player without a home
  (no land yet) has none.
- **When.** Camps are placed the first time the app asks in a game day
  (`get_kingdom` or `get_army`), from the Keep level at that moment. They
  stay all day; a defeated camp stays on the map, grey, until the next day's
  lairs appear at 4 a.m.
- **Strength.** Defense × 1.35^(Keep level − 1), and gold, wood, and stone ×
  1.2^(Keep level − 1): a stronger kingdom draws stronger camps, for better
  spoils. Crystal, gems, and XP stay as in the table. Gold is rounded to tens.
  On top of that comes [renown](#renown).
- **The founding week.** In a player's first 7 game days, the raiders' lair
  never hides a trap or a war host (`private.founding_settings()`), so a new
  player's first raids can't wipe out their army. Bigger lairs can.

## Renown

Lairs grow with the player who beats them (December 2026,
`*_lair_renown.sql`). Each lair tier keeps a renown per player
(`public.lair_renown`), from 0:

- **A fight won** against a lair raises its tier's renown by 1, **a fight lost**
  (a trap too) lowers it by 1, between 0 and 20 (`private.renown_settings()`).
  A trigger on `marches` does it when the fight is settled.
- **A lair is placed with its tier's renown**: its Defense, gold, wood and stone
  × 1.08^renown, on top of the Keep's growth (renown 10 is × 2.16, the cap
  × 4.66). Crystal, gems and XP don't grow. Today's lairs keep the renown they
  were placed with (`mist_camps.renown`), so a win shows from the next day.
- A player who keeps winning meets harder, richer lairs; one who loses meets
  easier ones; none is weaker than the Keep alone makes it.

Why not by army strength: lairs that grow with the garrison make recruiting
feel pointless (every new unit makes the next fight harder). Renown grows only
with winning, and pays more for it.

`get_army` gives each camp its `renown`, and `rules` the `renownStep`,
`renownMax` and the player's renown now per tier. The lair card shows
"36% stronger, with 36% more loot, because you keep winning" under its Defense, and a
won fight says tomorrow's lair will be stronger.

## Scenarios

Every lair hides one of six scenarios, picked by a per-player, per-day,
per-tier hash with these weights. The scenario multiplies the tier's Defense
and loot:

| Scenario | Chance | Defense | Loot | XP | What happens |
| -------- | ------ | ------- | ---- | -- | ------------ |
| Ordinary lair | 30% | × 1 | × 1 | × 1 | The usual fight. |
| Treasure hoard | 15% | × 1.2 | × 2.5 | × 1 | A little stronger, far richer. |
| Sleeping monsters | 15% | × 0.5 | × 1 | × 1 | Easy spoils. |
| Empty lair | 15% | × 0.3 | nothing | × 0.5 | An easy fight for almost nothing. |
| War host | 15% | × 2.5 | × 1.5 | × 2 | A real army, with spoils to match. |
| Trap | 10% | × 0.8 (it looks weak) | nothing | nothing | See below. |

- **A trap** springs whatever the Attack: the army doesn't win, 50% of every
  unit sent falls, **Archers too**, nothing is paid, and the trap is spent
  (the lair turns grey).
- **What the player sees.** Not the scenario: the camp card lists what the
  lair *could* hide, each with the Defense and spoils it would have, the
  truth always among them. How many depends on the Watchtower:

  | Watchtower | Possibilities shown |
  | ---------- | ------------------- |
  | none | 4 |
  | 1–2 | 3 |
  | 3–4 | 2 |
  | 5 and up | 1: the truth |

  The decoys come in a fixed order per lair, so a higher level only rules
  possibilities out. On the map a lair is labeled with its Defense range
  ("🛡 36–113") until only one possibility is left.
- **After a fight** the scenario is revealed, on the card and in the battle
  report.
- The scenario column of `mist_camps` is hidden from players: they read the
  table through column grants without it, and `get_army` sends only what the
  Watchtower allows.

## Marches

- **Sending.** The player picks how many of each unit to send. They leave the
  garrison at once. One army can be out at a time, and a defeated camp can't
  be raided again.
- **Speed.** The army marches at its slowest unit's speed: 4 km/h for
  Pikemen, Archers and Battlemages, 8 km/h for Knights, 12 km/h for Angels.
  The march back takes as long. 800 m takes 12 minutes each way.
- **The fight.** On arrival, the army's Attack (each unit's Attack times how
  many go, units of Tiers II and III at their own Attack: [Tiers](kingdom.md#tiers))
  against the camp's Defense. Attack ≥ Defense wins. A trap is the
  exception: see [Scenarios](#scenarios).
  - **A win** pays the loot (Treasury caps apply) and defeats the camp. Each
    unit sent loses 0.25 × (Defense ÷ Attack)² of its number, at least 3% and
    at most 25%, rounded down: the more the army outnumbers the camp, the
    fewer fall.
  - **A defeat** pays nothing and loses 35% of each unit sent. The camp
    stands.
  - **Archers are never lost** (the design document's "From the walls"),
    except in a trap.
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

**Small pockets fill themselves.** When a walk claims land, any area it
closes off that is completely enclosed by the player's land and no bigger
than 2 ha (a courtyard, a condo block, the strip between two parallel
streets) is claimed too, at once and for free: no walking pay, no XP
(`private.fill_pockets`, called by `private.claim_settled` after
`private.claim_walk`; tests in `supabase/tests/pockets_test.sql`). The
pockets that were already there were filled once when this shipped. Bigger
pockets, and pockets holding land a surge took, stay for the army. The 2 ha
is a placeholder in `private.pocket_settings()`.

- **Cost:** 3 Attack for every cell. A march that's too weak can't be sent.
- **The march:** like a raid, from home to the spot and back, at the slowest
  unit's speed, and one army out at a time. Units out don't defend in a surge.
  Walking within 100 m of the spot during the march leads the charge (+25%).
- **On arrival:** the cells still unclaimed (the player may have walked some)
  become the player's again (`claimed_cells`, claimed at the arrival time). The
  Mist fights back: 5% of each unit sent falls, never Archers.
- **No rewards:** reclaiming pays no walking resources or XP. Only the land
  comes back.

In the app, **Reclaim land** on the castle's panel (tap the castle on the map)
turns the next tap into a spot: the cells that can be reclaimed light up in gold, a panel says how much land
that is (in the player's unit) and the Attack it needs, or why nothing can be reclaimed there, and
**Choose units** opens the army picker.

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

- **The map** shows the day's camps with their Defense (a range while the
  lair could hide several things), grey once defeated.
  While an army is out, a dashed blue line runs from home to its camp, the
  army's badge moves along it, and a pill says where it is and how long is
  left. The army is loaded again when its leg ends, so the battle report
  shows as soon as the server has fought.
- **The camp card** (see [art](art.md#the-lair-screens)) shows the camp, where it is and how far,
  and its Defense. The possibilities stay under the hood: they don't appear as
  a list, only as the Defense range and in the odds; when only one is left,
  the card names the scenario with its loot. Then the army picker: units
  with −, +, and All, Attack against Defense, the expected outcome ("You'd probably
  win. If it's a trap, you'd lose about 21 Pikemen."; with one
  possibility left, the result and losses), whether leading the charge
  improves the odds, and the march time. A ✕ or a tap outside closes it.
- **The battle report** shows once per march: victory, defeat or "It was a trap!",
  what the lair hid, Attack against Defense, whether the player led the
  charge, who was sent, who was lost, the loot, and when the rest are home.
  A win is animated like a deed earned.
- **The Army tab** says which units are out on a march.

## API

| Function | What it does |
| -------- | ------------ |
| `get_army()` | Settles marches, places the day's camps, returns `{camps, march, away, rules, garrison}`. Each camp has `possible` (`[{scenario, defense, loot}]`), `scenario` (null until fought), and `defense`/`loot` (the truth once fought, else the highest Defense and an ordinary lair's loot). |
| `send_army(p_camp, p_units, p_request_id)` | Sends `{unit: count}` against a camp, once per request id. Returns `{ok, march}` or `{ok: false, reason}` (`no_camp`, `camp_defeated`, `army_away`, `no_units`, `not_enough_units`), with the army, economy and kingdom. |
| `get_kingdom()` | Now also settles marches, places camps, and returns `army`. |

## Values the sheet doesn't give

Every number on this page is a placeholder in `private.camp_settings()`
(last set in `supabase/migrations/*_balance_pass.sql`) and
`private.lair_settings()` (the scenarios, their weights, and what each
Watchtower level shows), until the economy sheet has a camps table: the tiers
(distance, Defense, loot), the Keep growth (×1.35 and ×1.2), the spot kinds,
the 250 m spacing, the unit speeds, the loss formula (0.25, 3%, 25%), the 35%
defeat loss, the units never lost, and the lead radius (100 m) and bonus
(25%). The founding week's safe lairs are in `private.founding_settings()`.

## Not done yet

- Scouts from the Watchtower find camps: see [Scouts](scouts.md). A warband
  or stronghold shows only once found.
- More than one army out at a time.
- Gold Mine conquest, which can share marches and battles.
