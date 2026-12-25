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

All thirteen buildings of the sheet can be built, each from its Ruler level:
the Keep, the Treasury, the Walls and the Barracks from level 1; the Archery
Range, the Watchtower and the Tavern from 3; the Stable, the Mage Guild and the
Trading Post from 5; the Cartographers' Guild from 15; the Order of the Dawn
from 25; and the Grail Wonder from 30. Every player
starts with a level 1 Keep. `private.kingdom_settings()` lists them (last in
`supabase/migrations/*_order_of_the_dawn.sql`). Where each one stands in the
painted scene, and its art, is in [Art](art.md).

What each building does:

| Building | Works now | Coming next |
| -------- | --------- | ----------- |
| Stable | Trains Knights from level 3 | Bike rides that claim more land (`bikeStripM`, `bikeKmFactor`) |
| Mage Guild | Trains Battlemages at level 5, and casts one more [spell](#spells) per level | |
| Trading Post | [Trades](#trading) with the game, and gives 2 to 4 free trade tickets a week | |
| Cartographers' Guild | New ground pays `newGroundGoldBonus` more gold (10% at level 1, up to 50%), and the walking strip widens to `walkingStripM` (35 m to 55 m each side) | |
| Order of the Dawn | 1, 2 or 3 Angels a week by its level (`angelsPerWeek`) | |
| Grail Wonder | 3,000 gold a day with the Keep tax, 25% more of everything walking harvests, and no surge can take frontier land | |

The Order of the Dawn was called the Dawn Gate until December 2026, and its id
in the code and the database is still `dawnGate`. Another building had its name
then, `orderOfTheDawn`, which placed beacons that kept land safe. It's gone, and
players who had built it got back what they paid
(`supabase/migrations/*_order_of_the_dawn.sql`). `get_powers` still answers with
no beacons, for apps from before that.

The Grail Wonder's numbers are only in the sheet's description, so they're in
`private.grail_settings()`. Its harvest bonus applies to what a walk pays when
it's uploaded; terrain resources paid later, once an area's terrain is known,
don't get it. The kingdom screen says "Coming later" on the Stable: bike rides
need the phone's motion sensors to tell a bike from a car in traffic, which
needs a new app build.

The wider walking strip applies to everything that reads it: claiming, walking
pay and the surge (`private.hero_bonus(user, 'strip_m')` adds the Guild's
meters, `private.cartographer_strip_m`). A wider strip makes each cell a
shorter walk, so the same distance pays the same; the walk claims more land.

## Trading

The Trading Post trades with the game. Every trade uses one trade ticket.
Tickets come from holding the weekly surge (1) and from the Trading Post: its
`freeTicketsPerWeek` (2 at levels 1 and 2, 3 at levels 3 and 4, 4 at level 5)
are paid once a game week, with the Keep tax (`private.settle_trade_tickets`,
a ledger row with reason `tickets` and the week as `ref`).

The rates are the sheet's **Trading** table at the Trading Post's level:

| Trade | Gives | Gets |
| ----- | ----- | ---- |
| Buy crystal | `buy3CrystalGold` gold | 3 crystal |
| Buy a gem | `buy1GemGold` gold | 1 gem |
| Wood for stone, stone for wood | `swapGive` (20) | `swapGet` (16 to 19) |
| Sell wood or stone | 20 | `sell20MaterialGold` gold |
| Sell crystal, sell a gem | 1 | `sell1CrystalGold`, `sell1GemGold` gold |

A game week buys at most `weeklyCrystalLimit` (6) crystal and
`weeklyGemLimit` (2) gems. Gold, wood and stone bought still stop at the
Treasury's caps. `public.trade(kind, request_id)` records each trade in
`public.trades`; a repeated request id returns the first answer.

## Spells

The Mage Guild casts the sheet's **Spells**, one more per level. Each costs
what the sheet says, in crystal and gems.

| Spell | Guild level | What it does |
| ----- | ----------- | ------------ |
| Lure | 1 | Once a day: pulls one of today's detours up to 300 m closer to the route, along the line from where the route passes. It stays at least 30 m off. Cast from the detour's card on the map. |
| Scry | 2 | Shows the sites within 500 m of a point, with their names, for 7 days, without claiming the land. Cast on the map. |
| Ward | 3 | Keeps land within 1 km of a point safe from the surge for 7 days: it doesn't count and can't be lost. The vacation tool. Cast on the map. |
| Rally | 4 | The next army sent (to a camp or to reclaim land) marches with the sheet's `rallyBonus` (25%) more Attack. One waits at a time. |
| Far Sight | 5 | Once a day: makes tomorrow's detours tonight and shows them. They open tomorrow. |

Tapping a spell opens its card: what it does, and what it costs beside what the
player has ([art.md](art.md#asking-before-something-is-spent)). Rally and Far
Sight are cast right there. Scry and Ward go on to the map, ready to aim, and
Lure to today's detours. On the map, tapping the castle offers Scry and Ward
too.

The radii and days the sheet gives only in words are in
`private.spell_settings()`. `public.cast_spell` records each cast in
`public.spell_casts`.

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
| Angel | Order of the Dawn, level 1 | 3,000 gold, 2 gems | 1, 2 or 3 by its level | 260 | 260 |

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

### Tiers

Each unit has a Tier II and a Tier III, each with its own name. A tier opens
when the unit's building **and** the Ruler reach the levels in the Units
sheet's "Tier II unit" and "Tier III unit" tables.

**Tier II** is stronger all round: 1.5 times Tier I's Attack and Defense
(`Tier2_Stats`) for about 1.35 times the gold.

| Tier I | Tier II | Building level | Ruler level | Cost | Attack | Defense |
| ------ | ------- | -------------- | ----------- | ---- | ------ | ------- |
| Pikeman | Shieldwarden | Barracks 2 | 5 | 80 gold | 3 | 9 |
| Archer | Mist Ranger | Archery Range 2 | 11 | 200 gold | 21 | 5 |
| Knight | Dawn Rider | Stable 4 | 17 | 550 gold | 66 | 60 |
| Battlemage | Stormcaller | Mage Guild 5 | 23 | 950 gold, 1 crystal | 75 | 18 |
| Angel | Seraph (Seraphim) | Order of the Dawn 2 | 27 | 4,000 gold, 3 gems | 390 | 390 |

**Tier III** is the defensive tier: it keeps Tier II's Attack, and its Defense
is 2.5 times Tier I's (`Tier3_Defense`). It's never worse than Tier II (the
rules generator checks), so a promotion never takes anything away.

| Tier II | Tier III | Building level | Ruler level | Cost | Attack | Defense |
| ------- | -------- | -------------- | ----------- | ---- | ------ | ------- |
| Shieldwarden | Lionguard | Barracks 4 | 14 | 110 gold | 3 | 15 |
| Mist Ranger | Sentinel | Archery Range 3 | 20 | 270 gold | 21 | 8 |
| Dawn Rider | Paladin | Stable 5 | 26 | 750 gold | 66 | 100 |
| Stormcaller | Wardweaver | Mage Guild 5 | 29 | 1,300 gold, 2 crystal | 75 | 30 |
| Seraph | Archangel | Order of the Dawn 3 | 30 | 5,500 gold, 4 gems | 390 | 650 |

A player has **one tier of each unit**: two of the same unit side by side is
more than a phone screen can make clear, and building the level that opens
a tier should feel like the reward it is.

- **New recruits** arrive at the highest tier that is open, at its price. Every
  tier's recruits come from the same weekly pool: the +25% a building level
  still grows it.
- **Units already owned are promoted for free** (December 2026,
  `*_free_tier_two.sql`, then `*_unit_tier_three.sql`):
  `private.promote_troops` moves every unit at home to the highest tier of its
  that is open. It runs at the end of
  `private.settle_marches`, so every call that settles marches promotes
  (`get_kingdom`, `get_army`, recruiting, the surge), and right after
  `build_building`, so a Barracks upgrade shows its Shieldwardens at once.
  Units out on a march are promoted when they come home. The sheet's
  "Upgrade" columns for Tier II are no longer charged; Tier III has none.
- **An app from before Tier III** would show `pikeman-3` as no Pikemen at all.
  So the app says which tiers it can show when it loads the kingdom
  (`get_kingdom`'s `p_top_tier`; 2 when it says nothing), the server keeps the
  highest it has heard in `player_economy.top_tier`, and promotes no further
  than that. Such a player keeps Tier II until their app updates.
- The tiers are counted apart, under a **troop id**: the unit's id for Tier I
  (`pikeman`) and the id with `-2` or `-3` for the others (`pikeman-2`). Garrisons,
  marches, battle losses and surge losses all use troop ids.
  `private.troop(id)` gives a troop's rules: its tier, Attack, Defense, power
  and cost. A unit's speed and passives (Archers are never lost, Pikemen stand
  firm in surges) are the same at every tier.
- `recruit_units(p_unit, p_count, p_request_id, p_tier default 1)`
  recruits at the tier asked for. An app from before tiers sends no tier, so
  it recruits Tier I at the price it shows; those are promoted on the next
  call, so such an app saves the difference (20 gold a Pikeman). A tier fails
  with `needs_building` or `ruler_level` until it's open.
- `upgrade_units(p_unit, p_count, p_request_id)` stays for apps from before
  free promotion: with no Tier I units left at home it fails with
  `not_enough_units`.

The app shows the tier a unit recruits at, by its name at that tier: the unit
screen, its card on the Army tab and the building's "Units" row show that
tier's stats and art, with what it adds over the one before (▲3) after Attack
and Defense; under Recruit, the unit screen says what the next tier needs. The
building level that opens a tier says so on the building's screen: "Tier III
opens: Lionguards", or "Tier III at Ruler 14" when the Ruler isn't there yet.
When a tier opens, a card says so once ("Lionguards! Shieldwardens, now at
Tier III", `components/tier-up-card.tsx`, remembered in the `tier2_shown` key
of the phone's store: `pikeman` for Tier II, `pikeman-3` for Tier III). A tier
the player went straight past gets no card. Names and gains are in
`mobile/src/lib/troops.ts`.

## Moving the castle

The castle stands on the first land the player claimed, where their first walk
began. That isn't always where they live, so they can move it: **Move your
castle** on the Keep's screen, or **Move castle** on the castle's panel (tap
the castle on the map). Either way the map waits for a tap on the player's land, asks, and
shows the castle standing there.

- It goes on the player's own land: their cell nearest the tap, at most 40 m
  away (`private.castle_rules()`, a placeholder).
- Once a game day, free. The place it already stands on is always fine, so a
  retry is safe.
- **The day's open detours** are made again around the new place, also
  tomorrow's when Far Sight already showed them. Collected ones stay.
- **Lairs** already out stay for the day, and a march under way is untouched.
  Tomorrow's lairs gather around the new place.
- The 150 m the Mist never takes, the scouts' directions, the length of
  marches, and the mines the castle sees are all measured from the castle, so
  they follow at once.

`public.move_castle(p_lat, p_lng)` returns `{ok, lat, lng, nextAt}`, or
`{ok: false, reason}` with `no_land`, `not_your_land` or `once_a_day`. The SQL
is `supabase/migrations/*_move_castle.sql`, the tests
`supabase/tests/move_castle_test.sql`, the app's side `mobile/src/lib/home.ts`
and `mobile/src/hooks/use-home.ts`.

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
| The Order of the Dawn's `angelsPerWeek` replaces the usual growth for Angels. | `private.weekly_recruits` |
| The Grail Wonder's gold a day and harvest bonus. | `private.grail_settings` |
| A unit's speed and passives are the same at every tier. | `private.troop` |

`build_building`, `recruit_units` and `upgrade_units` resolve a due Mist surge before they
run, so a construction or recruitment just after Monday 4 a.m. can't change
the surge that closed the week.
