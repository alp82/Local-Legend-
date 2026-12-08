# The kingdom

This page describes the kingdom screen's rules: building, the daily
construction, Pikemen, and Treasury caps. The numbers come from
`Local Legend_Economy.xlsx` through the generated rules (see
[Game rules as data](rules.md)). The SQL lives in
`supabase/migrations/*_kingdom.sql`.

The server is the authority for every spend. The app previews costs and
blockers from the same rules to label its buttons, then shows what the server
returns.

## Plots

All fourteen buildings of the sheet can be built, each from its Ruler level:
the Keep, the Treasury, the Walls and the Barracks from level 1; the Archery
Range, the Watchtower and the Tavern from 3; the Stable, the Mage Guild and the
Trading Post from 5; the Cartographers' Guild from 15; the Order of the Dawn
from 20; the Dawn Gate from 25; and the Grail Wonder from 30. Every player
starts with a level 1 Keep. `private.kingdom_settings()` lists them (last in
`supabase/migrations/*_all_buildings.sql`). Where each one stands in the
painted scene, and its art, is in [Art](art.md).

What each building does:

| Building | Works now | Coming next |
| -------- | --------- | ----------- |
| Stable | Trains Knights from level 3 | Bike rides that claim more land (`bikeStripM`, `bikeKmFactor`) |
| Mage Guild | Trains Battlemages at level 5 | Spells |
| Trading Post | Can be built and levelled | Trading, with its better rates and free tickets |
| Cartographers' Guild | New ground pays `newGroundGoldBonus` more gold (10% at level 1, up to 50%) | The wider walking strip (`walkingStripM`) |
| Order of the Dawn | Can be built and levelled | Beacons at places visited every week |
| Dawn Gate | 1, 2 or 3 Angels a week by its level (`angelsPerWeek`) | |
| Grail Wonder | 3,000 gold a day with the Keep tax, 25% more of everything walking harvests, and no surge can take frontier land | |

The Grail Wonder's numbers are only in the sheet's description, so they're in
`private.grail_settings()`. Its harvest bonus applies to what a walk pays when
it's uploaded; terrain resources paid later, once an area's terrain is known,
don't get it. The kingdom screen says "Coming next" on the buildings with a
part still to come.

## Building

Building is instant and pays the level's cost from the **Building Costs**
sheet. It also pays the level's construction XP to Ruler XP.

To build a level, all of these must hold:

| Rule | Source |
| ---- | ------ |
| The building isn't at its top level (10, or 7 for the Barracks). | `maxLevel` |
| The Ruler level is at least the level's Ruler requirement. Keep level N needs Ruler level 3N − 2; other buildings need the same Ruler level as the Keep level they match. | `requiredRulerLevel`, `unlockRulerLevel` |
| The Keep is at least the level being built. No building can pass the Keep. | `requiredKeepLevel` |
| Fewer constructions than the day allows (see below). | `private.builds_per_day()` |
| The balances cover the cost. | `cost` |

The app sends the level the player tapped. If the building already has that
level, or the level isn't the next one, the server refuses, so a tap on an
out-of-date screen can't build the level after it.

### Constructions a day

A player can build once per game day (the sheet's `construction.buildsPerDay`),
three times on the founding day (the game day they signed up), and twice a day
from Ruler level 15 (the sheet's second builder, `Builder2_Ruler`).
`private.builds_per_day()` counts them; the founding day's 3 is a placeholder in
`private.founding_settings()`, from the balance pass (see
[Balance](balance.md)). The starting resources pay for Walls, a Barracks, and a
Treasury that day. `get_kingdom` returns `buildsPerDay` and `foundingDay`, and
the kingdom screen's pill counts the founding day's constructions down. Game days start at 4 a.m. in the
player's time zone, as described in
[The game day and time zones](economy.md#the-game-day-and-time-zones). The
count comes from the server's record of constructions, so restarting or
reinstalling the app changes nothing.

Each construction records its game day in the time zone at the time. The
kingdom's game day never goes back:

- **Moving west** (for example, from Kiritimati to Los Angeles) puts the clock
  on an earlier date. The kingdom stays on the latest day it has used, so the
  player waits until that day is over locally. This can delay the next
  construction by up to a day.
- **Moving east** (for example, from Los Angeles to Kiritimati) can make the
  next 4 a.m. come sooner, but a day that already built still can't build
  again. Combined with the server accepting a time zone change at most once a
  day, a player can't build more often than the day allows.

## Units

Each unit trains at its own building, at its cost in the **Units** sheet, with
no upkeep:

| Unit | Building | Cost | Recruits a week | Attack | Defense |
| ---- | -------- | ---- | --------------- | ------ | ------- |
| Pikeman | Barracks, level 1 | 60 gold | 14 | 2 | 6 |
| Archer | Archery Range, level 1 | 150 gold | 9 | 14 | 3 |
| Knight | Stable, level 3 | 400 gold | 5 | 44 | 40 |
| Battlemage | Mage Guild, level 5 | 700 gold, 1 crystal | 3 | 50 | 12 |
| Angel | Dawn Gate, level 1 | 3,000 gold, 2 gems | 1, 2 or 3 by Dawn Gate level | 260 | 260 |

Attack wins fights at lairs; Defense holds the walls against the Mist (a
unit's surge power is its Defense). Melee units (Pikemen, Knights) are the
defenders; Archers and Battlemages hit hard but wear little armor. Angels do
both.

All grow the same way, except the Angels; the numbers below are the
Pikemen's. Archers start from 9 a week, Knights from 5 at Stable level 3, and
Battlemages from 3 at Mage Guild level 5.

Recruits grow weekly, as the sheet describes:

- New recruits appear every Monday at 4 a.m. local, at the start of the
  Monday game day.
- A week grows `ROUND(14 × (1 + 0.25 × (Barracks level − 1)))` recruits: 14 at
  Barracks level 1, 18 at level 2, and 21 at level 3. The base (14), the bonus
  (25% per level), and the unlock level come from the sheet.
- Recruits not recruited carry over one extra week, then expire. Recruiting
  takes last week's recruits first.
- A week grows at the Barracks level the week started with, so an upgrade
  counts from the next Monday.
- The week a Barracks is first built, its recruits appear at once. Without
  this, a new player would wait until Monday.

The garrison defends against the weekly Mist surge, which costs it 5% when it
holds and 20% (Pikemen 10%) when it breaks through. See
[The weekly Mist surge](mist.md).

## Treasury caps

Without a Treasury, nothing is capped. Once a player has one, gold, wood, and
stone pay only up to its caps: 5,000 gold and 60 wood and stone at level 1,
rising about 35% a level (the **Building Effects** sheet). Crystal and gems are
never capped.

- What doesn't fit is lost. The ledger records it in `details.capped`.
- A balance saved above a cap before the Treasury was built is kept, but
  nothing more is paid into it until it drops below the cap.
- Spending is never capped.
- The caps apply to every payment: the Keep tax, walking, and terrain. The
  `reward` of a walk and `keepTaxPaid` report what was earned before the cap;
  the balances show what was kept.

## Retries

Every construction and recruitment carries a request id: a UUID the app makes
once per tap and reuses on every retry. The server stores each successful
action under its id. A request with an id it has seen returns the first result
with `duplicate: true` and changes nothing, even on a later day.

A refused request (not enough gold, the day's construction used) changes
nothing and isn't stored, so the app can retry it safely.

## Values the sheet doesn't give

These choices fill gaps in the sheet and the design document. Each lives in
one place:

| Choice | Where |
| ------ | ----- |
| The week a Barracks is first built, its recruits appear at once. | `private.weekly_recruits` |
| A Barracks upgrade changes weekly recruits from the next Monday. | `private.weekly_recruits` |
| No caps without a Treasury; pay beyond a cap is lost; balances above a cap are kept. | `private.treasury_caps`, `private.credit` |
| At most 1,000 units per request (an input guard, not a game rule). | `private.kingdom_settings` |
| The Dawn Gate's `angelsPerWeek` replaces the usual growth for Angels. | `private.weekly_recruits` |
| The Grail Wonder's gold a day and harvest bonus. | `private.grail_settings` |

`build_building` and `recruit_units` resolve a due Mist surge before they
run, so a construction or recruitment just after Monday 4 a.m. can't change
the surge that closed the week.
