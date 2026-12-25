# Legends

Players read **Legends** (they were called Deeds until December 2026, which sounded like
paperwork). The code, the database, the economy sheet and this page still say *deed*; only the
words on screen changed.

Deeds are long goals that reward a player for everything they do: walking,
detours, lairs, building, the army, mines, and surges. Each deed counts one
thing and has three tiers: bronze, silver, and gold. When a tier's target is
reached, the player claims it once and gets its reward: Ruler XP and a few
resources.

## How deeds work

- **Progress comes from what the game already records**, so a player's history
  counts from the start: km walked, chests opened, lairs cleared, and so on.
  Nothing new is tracked for deeds.
- **A tier pays only when the player claims it**, on the Legends screen (the
  Ruler screen, then **Legends**). Each tier is claimed once. Claiming a tier again
  returns the first claim and pays nothing more, so a retry after a dropped
  connection is safe.
- **Tiers don't have to be claimed in order.** A player who reaches silver
  before claiming bronze can claim both.
- **Losses don't take progress away.** Each measure only grows: units recruited
  (not the army's size), mines captured once (even if a surge takes the land
  back), and a player's longest walking streak.
- **The map announces tiers ready to claim**, once each, on a card like an
  opened chest's: the medal bursting into light, the reward waiting, and a
  **Go to Legends** button to the Legends screen. Several tiers that become
  ready at once are one announcement that lists them.

## The deeds

Each cell is the target, then what the tier pays.

| Deed | Counts | Bronze | Silver | Gold |
| ---- | ------ | ------ | ------ | ---- |
| The Long Road | km walked | 25: 50 XP, 300 gold | 150: 150 XP, 3 crystal | 600: 400 XP, 2 gems |
| Trailblazer | km of new ground | 5: 50 XP, 300 gold | 40: 150 XP, 3 crystal | 200: 400 XP, 2 gems |
| Steadfast | walking days in a row | 3: 50 XP, 200 gold | 7: 150 XP, 3 crystal | 30: 400 XP, 2 gems |
| Chest Hunter | chests opened | 5: 50 XP, 300 gold | 30: 150 XP, 20 wood, 20 stone | 120: 400 XP, 2 gems |
| Treasure Seeker | crystal or gem chests | 2: 50 XP, 2 crystal | 10: 150 XP, 5 crystal | 40: 400 XP, 2 gems |
| Lair Breaker | lairs cleared | 5: 50 XP, 300 gold | 30: 150 XP, 3 crystal | 120: 400 XP, 2 gems |
| Stormbreaker | strongholds cleared | 1: 75 XP, 400 gold | 10: 200 XP, 5 crystal | 40: 500 XP, 3 gems |
| Master Builder | building levels | 5: 50 XP, 25 wood, 25 stone | 20: 150 XP, 60 wood, 60 stone | 60: 400 XP, 2 gems |
| Lord of the Keep | Keep level | 3: 75 XP, 400 gold | 6: 200 XP, 5 crystal | 10: 500 XP, 3 gems |
| Warlord | units recruited | 20: 50 XP, 300 gold | 100: 150 XP, 3 crystal | 400: 400 XP, 2 gems |
| Prospector | mines captured | 1: 50 XP, 25 wood, 25 stone | 5: 150 XP, 3 crystal | 15: 400 XP, 2 gems |
| Mistwarden | surges held | 1: 75 XP, 400 gold | 8: 200 XP, 5 crystal | 26: 500 XP, 3 gems |

What each measure counts:

| Measure | Counts |
| ------- | ------ |
| km walked | Every km walked, on the player's land and on new ground |
| km of new ground | Km walked on land the player didn't hold yet |
| walking days in a row | The longest run of game days with at least 1 km walked (`walkingDayKm`) |
| chests opened | Detour offers collected |
| crystal or gem chests | Collected detour offers that held crystal or gems |
| lairs cleared | Lairs (Mist camps) defeated, any tier |
| strongholds cleared | Tier 3 lairs defeated |
| building levels | Levels built across the 14 buildings; the Keep's starting level doesn't count |
| Keep level | The Keep's level |
| units recruited | Every unit recruited, ever |
| mines captured | Mines that came onto the player's land, once each |
| surges held | Weekly surges held |

## Rewards and balance

Bronze tiers come in the first days and pay a little gold or materials. Silver
tiers take weeks and pay crystal. Gold tiers take months and pay gems.

All 36 tiers together pay 7,725 XP (about a fifth of the XP to reach Ruler level
30), 2,900 gold, 130 wood, 130 stone, 40 crystal, and 27 gems. The bronze tiers
pay 675 XP, which a new player can reach in the first week or two, about one
Ruler level then.

Gold, wood, and stone go through the ledger like every reward, so the
Treasury's caps apply: what doesn't fit is lost, and the claim pop-up says so.
Crystal, gems, and XP are never capped.

The balance simulations in [Balance](balance.md) don't include deeds yet.

## Where deeds live

| Part | Where |
| ---- | ----- |
| Targets and rewards | The **Deeds** sheet of `Local Legend_Economy.xlsx`, and the named cell `Deed_Day_km` on it. `node scripts/generate-rules.mjs` writes them into `rules.deeds` ([Game rules as data](rules.md)) |
| Progress and claims | `supabase/migrations/20261218090000_deeds.sql`: `private.deed_measures` computes every measure, `public.get_deeds` lists progress and claims, `public.claim_deed` claims a tier, and `public.get_news` lists the tiers ready to claim. Claims are in `public.deed_claims`; rewards are in `public.economy_ledger` with reason `deed` and ref `<deed>:<tier>` |
| App | `mobile/src/app/deeds.tsx` (the screen), `mobile/src/lib/deeds.ts` (what a card shows), `mobile/src/lib/deedsApi.ts` (the server calls), the **Legends** row on `mobile/src/app/ruler.tsx`, and the pop-up in `mobile/src/components/news-card.tsx` |
| Tests | `supabase/tests/deeds_test.sql`, `mobile/src/lib/__tests__/deeds.test.ts` |

To change a target or a reward, edit the **Deeds** sheet and regenerate the
rules. A deed can count any measure in the table above; adding a deed that
counts something new also needs the measure in `private.deed_measures` and in
`DEED_MEASURES` in `scripts/generate-rules.mjs`.
