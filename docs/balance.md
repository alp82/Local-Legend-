# Balance

This page describes the balance pass of December 2026: the pacing it aims
for, what changed, and simulated results before and after. The numbers live
in `Local Legend_Economy.xlsx` (through the generated rules, see
[Game rules as data](rules.md)) and in
`supabase/migrations/20261211090000_balance_pass.sql`, which holds the
values the sheet doesn't have. The tests are `supabase/tests/balance_test.sql`.

## The pacing

The brief: similar games give a few wins in the first minutes, then a long
grind where the goal always looks close, and the longer you play the harder,
and more exciting, it gets.

That is mostly how the genre works, with three corrections for this game:

- **Harder should mean bigger, not more failure.** Good builders keep the
  success rate of what a player tries roughly steady. What grows is the size
  of each step (costs rise faster than income, so each level takes longer)
  and the stakes (a bigger realm draws a stronger Mist, lairs grow with the
  Keep). If players fail more the longer they play, they quit. Here a player
  who keeps Walls and the army level with the Keep holds most surges; one who
  ignores defense loses most of them.
- **The grind is measured in days, not sessions.** Walking games can't sell
  "one more hour": a player walks a few km a day, and daily caps stop longer
  walks from paying more. So the long climb is paced by the calendar. The
  short loops are daily (the tax, detours, lairs, one construction), weekly
  (the surge, distance goals, scouts, recruits), and seasonal (bosses and
  seasons, later).
- **Long goals should be visible and honest.** The Ruler screen shows what
  each level unlocks. The top level is far away (about 3 months for the most
  active players, 5 to 6 months for players who take detours, longer for
  routine walkers), but every week has something to finish.

The pass targets this curve:

| Phase | Target | Simulated (routine / detour-taker / explorer) |
| ----- | ------ | --------------------------------------------- |
| First minutes | 3 constructions on the founding day, Ruler level 3 to 4 on day 1 or 2 | All three: level 3 on day 1, level 4 on day 2 |
| First week | Level 5 to 8, Keep level 2, the gentle first surge held | Level 5 / 6 / 8, Keep 2 / 2 / 3, held |
| First month | Level 8 to 16, Walls and Keep at 2 to 5 | Level 8 / 11 / 16 |
| The long climb | Level 15 in 1 to 3 months, level 20 in 1.5 to 4.5 months | Level 15 on day 77 / 45 / 27; level 20 on day 133 / 77 / 42 |
| The top | Level 30 for the most active in about 3 months | Day 98 for explorers, 175 for detour-takers |

## What changed

| Area | Before | After | Why |
| ---- | ------ | ----- | --- |
| Starting resources | 2,000 gold, 20 wood, 20 stone | 2,500 gold, 25 wood, 40 stone | With the founding day, the start pays for Walls, a Barracks, and a Treasury on day 1 |
| Constructions a day | 1 (the sheet's second builder wasn't applied) | 3 on the founding day; 2 from Ruler level 15 | The early wins; a late-game step up. `private.builds_per_day()` |
| Ruler XP table | Level 3 at 350, level 30 at 48,850 | Level 3 at 300, level 30 at 41,425 (`XP_L3` 200, `XP_L4` 300, `XP_L5` 450, `XP_Step` 85) | Faster first levels; the curve was tuned with the new XP sources |
| Usual routes | 15 XP per km, at most 75 a day | 20 XP per km, at most 100 a day | Routine walkers were too slow once lair XP shrank |
| Weekly distance goals | In the sheet, not paid | 10, 20, and 40 km pay 100, 100, and 150 XP, once a week | A weekly loop for every player. `private.settle_weekly_goals()` |
| Detour rewards | The same for every length: 600 gold, 8 wood, 8 stone (or 3 crystal, or 1 gem), 75 XP | Short × 0.5, long × 1, expedition × 2.5; gems 1, 1, 2; XP 50, 100, 150 | A 40-minute expedition paid the same as a 3-minute detour. `private.detour_band_rewards()` |
| Daily lairs | Raiders 45 Defense, 400 gold, 40 XP; warband 150, 900, 90; stronghold 400, 2,000, 200. Grew +40% Defense and +25% loot a Keep level, XP and crystal included | Raiders 25, 80 gold, 15 XP; warband 120, 200, 35; stronghold 350, 500, 80. Grow ×1.35 Defense and ×1.2 gold, wood, and stone a Keep level, compounding; crystal, gems, and XP stay | Lairs paid 54 to 65% of all gold and filled every Treasury |
| Founding week | Any lair could be a trap or a war host | The raiders' lair is never a trap or a war host in the first 7 days | A new player's first fights shouldn't wipe out their army. `private.founding_settings()` |
| Unit power in surges | Pikeman 1, Archer 3, Knight 8, Battle Mage 15, Angel 60 | Equal to Defense: 6, 3, 40, 12, 260 (first 6, 10, 20, 70, 220; Defense was reworked right after, see below) | Pikemen (60 gold) were worse than Archers (150 gold) at every job. Now Pikemen are the cheap defenders and Archers the safe raiders |
| Walls defense | 150 at level 1, ×1.5 a level | 500 at level 1, ×1.5 a level (19,220 at level 10) | Walls matter next to the Keep draw |
| Weekend bosses | None | A win pays 600 gold, 8 wood, 8 stone, 3 crystal, 2 gems and 150 XP at Keep level 1 (gold, wood and stone ×1.2 a Keep level), a flawless win half again as much, a loss 150 gold and 40 XP, once a weekend. Every win leaves one artifact piece, so three take about three months. Artifacts add up to +35% Attack, +45% Keep gold, +60% speed or +35% Defense | A reason for a long walk at the weekend. The boss's health follows the Keep and the player's army, so it stays a fight ([bosses](bosses.md)) |
| Keep draw on the surge | 0 (the user's earlier decision) | 400 at Keep level 1, ×1.55 a level (20,660 at level 10) | Without it, no simulated routine or detour-taking player ever lost a surge. It grows slightly faster than Walls, so upgrading the Keep raises the stakes |
| Season pressure | 1.0 to 2.0 over 9 weeks | 1.0 to 1.5 | With the Keep draw and 2.0, a detour-taker held only 12 of 26 surges; with 1.5, 23 |
| Gold Mine | 200 gold a day (+100 a level); capturing it paid 400 | 150 a day (+75 a level); capturing it pays 300 | With lair gold cut, mines became explorers' biggest source after the tax; this keeps them under a fifth of gold |

Right after the pass, unit Defense was reworked so armor makes sense: melee
units defend, ranged and magic units barely do. Archers went from 10 to 3,
Battlemages from 70 to 12, Knights from 20 to 40, and Angels from 220 to 260;
Pikemen stay at 6. Defense counts only against the Mist (fights at lairs use
Attack), so Pikemen-first armies defend as before. In the 26-week model with
every building and unit, the routine walker still holds 26 surges and the
detour-taker 25; the explorer holds 5 instead of 9, partly holding the rest,
until the Grail Wonder keeps their frontier.

The Keep draw reverses the earlier decision to have none (see
[The weekly Mist surge](mist.md#the-decision)). That decision was made when
Walls were 150 and a Pikeman defended with 1, so any draw broke every surge.
With Walls at 500 and a Pikeman at 6, a draw of 400 is what makes the surge a
threat at all.

## Not changed

These were checked and kept:

- **The Keep tax** (300 a day, +100 a Keep level). It's the steady base, 33
  to 49% of gold in the simulations.
- **Building costs** and their growth. With lair gold cut, they pace the
  climb: before the pass, players waited 5 to 22 days in 26 weeks for
  resources; after, 90 to 150, mostly in the late game.
- **Unit costs and weekly recruits.** Recruits per week stay the limit on the
  army; Defense now counts, so the same recruits defend better.
- **Scouts** (1 km, each direction once a week).
- **Mines on the map**: 2 Sawmills, 2 Quarries, and 1 Gold Mine at most per
  zoom-14 area, at least 150 m apart. They already reward walking out; the
  Gold Mine's output went down instead. Since then, quarters of an area
  without a mine get a Sawmill or a Quarry: in the middle of Kraków that's 5
  mines an area (about 2 per km²) where there were 3 to 4. Gold Mines didn't
  change, so the extra income is a little wood and stone.
- **Where detours are**: around home (the user's decision; on 2 days of 7 they
  went along the routes at first). Only their rewards changed.
- **Lair scenarios** (hoard, sleeping, empty, war host, trap) and the
  Watchtower's intel.

## Simulated results

`scripts/simulate-surge.mjs` checks the first six weeks of surges. A longer
model, kept outside the repository, simulated 26 weeks of the three players
from the sheet's **Players** tab: a routine walker (2.5 km of usual routes a
day, lairs 3 days a week), a detour-taker (3 km, 3 detours a week, 1.5 km of
new ground at weekends, lairs 5 days a week), and an explorer (3 km, a detour
a day, 6 km of new ground at weekends, a lair every day). It builds with the
seven plots the app has today and recruits Pikemen and Archers.

| Result over 26 weeks | Before | After |
| -------------------- | ------ | ----- |
| Lairs' share of gold | 60% / 65% / 54% | 21% / 24% / 13% |
| Lairs' share of XP | 40% / 38% / 27% | 14% / 11% / 4% |
| Gold lost to Treasury caps | 238,000 / 570,000 / 964,000 | 5,000 / 0 / 165,000 |
| Surges held of 26 | 26 / 26 / 21 | 26 / 23 / 8 (the rest partly held) |
| Ruler level 10 | Day 49 / 28 / 15 | Day 35 / 21 / 13 |
| Ruler level 20 | Day 144 / 87 / 51 | Day 133 / 77 / 42 |
| Ruler level 30 | Not reached / day 170 / day 112 | Not reached / day 175 / day 98 |

Explorers partly hold most surges after the pass: their frontier grows to
hundreds of km, and strength is 10 per frontier km. A partly held surge takes
a small share of the frontier (about 1 to 3% here) and still pays 75 XP. The
explorer's 165,000 gold lost to caps comes from finishing all seven plots by
week 17; the remaining buildings will spend it. With every building and unit
of the design document (and the same rules), the detour-taker holds 25 of 26
surges and nobody loses gold to caps.

**Unit Tier II** (December 2026, [Tiers](kingdom.md#tiers)) came after this
pass. In the six-week model, a player who upgrades the Keep reaches Barracks 2
and Ruler 5 in week 2, then recruits Pikemen II (80 gold, power 9) and
upgrades the rest: garrison defense rises by about 5 to 15% by week 6, and the
twelve runs hold 43 of 72 surges instead of 37. A player who keeps the Keep at
level 1 can't build Barracks 2, so nothing changes for them. Explorers still
break through from week 3, as their frontier, not their garrison, sets the
strength. Surge strength doesn't follow the garrison, so later tiers (Knights
II at Ruler 17, Angels II at 27) make surges easier for the players who reach
them; the Keep draw is the lever if that proves too much.

**Free Tier II and lair renown** (December 2026) came next. Promotion is now
free, so the model's player keeps the upgrade gold (20 a Pikeman, a few hundred
gold in week 2) and every Pikeman defends at 9 from the day Barracks 2 and
Ruler 5 meet, a little more than the paid upgrade gave; the surge numbers above
are a floor. Lairs now grow with each tier's renown (+8% Defense and loot per
win, −8% per loss), so a player who wins every day meets lairs about twice as
strong after ten wins of a tier, and earns about twice the gold from them.
Neither was run through the six-week model yet: play should show whether the
renown step is right.

**Unit Tier III** (December 2026) is the defensive tier: Attack stays at Tier
II's, so lairs and bosses don't get easier, and Defense goes from 1.5 to 2.5
times Tier I's, so a garrison all at Tier III defends two thirds better than at
Tier II. It comes late (Ruler 14 for Pikemen, 20 to 30 for the rest), past the
six weeks the model covers, so it wasn't run through it. By hand, at Keep 10 and
the season's last week the Mist draws about 31,000 and Walls 10 hold 19,220 of
it; 200 Pikemen and 100 Knights add 7,800 at Tier II and 13,000 at Tier III. So
a player who raised all of that and built up an army now holds the hardest
surge (32,220) where they just missed it before (27,020), as long as their
frontier is short. `Tier3_Defense` is the lever if play shows late surges are
too easy.

## Levers for the next pass

If play shows a part is off, these are the single values to change:

| Symptom | Lever | Where |
| ------- | ----- | ----- |
| Surges feel too hard or too easy | Keep draw, or strength per frontier km (10) | `private.surge_settings()`, sheet `Mist_Per_km` |
| Explorers lose too much land | Strength per frontier km, or the faded multiplier | Sheet `Mist_Per_km`, `Faded_Mult` |
| Late surges too easy with Tier III | Tier III Defense (2.5 times Tier I) | Sheet `Tier3_Defense` |
| Lairs too rich or too weak | Tier Defense and loot, growth | `private.camp_settings()` |
| Lairs grow too fast or too slow for strong players | Renown step (8%) and cap (20) | `private.renown_settings()` |
| Early levels too slow or fast | `XP_L3` to `XP_L5`, `XP_Step` | Sheet **Inputs** |
| Detours not worth it | Band multipliers and XP | `private.detour_band_rewards()` |
| The first day too generous | Founding constructions | `private.founding_settings()` |

## Follow-ups

Parts of the design that would add to the long climb, not in this pass:

- Taking a Gold Mine by force, with the army, instead of only by walking.
- Hero gifts that grow at Ruler levels 10, 20, and 30.
- Place cards and boss XP, which come with those features.
