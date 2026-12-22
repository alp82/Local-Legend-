# Heroes

A new player picks one of 8 heroes and types their own name. Their Ruler is
then "<name> the <hero's title>": Anna the Wayfinder, Tom the Builder. Each
hero gives the kingdom one gift, its ability.

The SQL lives in `supabase/migrations/*_heroes.sql`, and the tests in
`supabase/tests/heroes_test.sql`. The app's hero data is in
`mobile/src/lib/heroes.ts`, the pictures in `mobile/src/components/hero-art.ts`
(cut from `UI Assets/Hero - *.png` by `mobile/scripts/cut-ui-assets.mjs`), and
the picker in `mobile/src/components/hero-picker.tsx`.

The server is the authority for every ability. The app words them, and
mirrors the Builder's discount, the Warlord's attack and the Rider's speed in
its previews.

## Names

The heroes don't have names of their own: the player names their Ruler.

- **2 to 20 characters:** letters (accents included), spaces, apostrophes
  and hyphens. No digits or symbols, and it starts and ends with a letter.
  Extra spaces are tidied.
- **Not unique.** Many players will be called Anna. On a leaderboard the
  portrait and the title tell them apart: Anna the Seer, Anna the Warlord.
- **Rename any time,** from the Ruler screen.

## Picking

- The picker covers the game at first launch, until the player picks a hero
  and names their Ruler. Offline, the game stays playable and the picker
  shows once the server answers.
- **The hero can change once a season** (63 days), from the Ruler screen.
  The Ruler screen says when the next change is allowed.

- **It decides who walks the map:** the Wayfinder, Warden, Pathfinder and Seer
  are women, the Treasurer, Warlord, Builder and Rider men, and the hero on
  the map is a woman or a man to match (`heroLook`, see
  [the hero on the map](art.md#the-hero-on-the-map)).

## The 8 heroes

| Hero | Gift | Server setting |
| ---- | ---- | -------------- |
| Wayfinder | Walks claim a strip 5 m wider on each side (35 m instead of 30) | `strip_m: 5` |
| Treasurer | The Keep's daily gold tax is 15% higher | `tax: 0.15` |
| Warden | Surge defense (Walls and garrison) is 10% higher | `defense: 0.10` |
| Warlord | 10% more Attack against Mist camps; leads the charge from 200 m | `attack: 0.10`, `lead_radius_m: 200` |
| Pathfinder | 2 more detour offers a day | `offers: 2` |
| Builder | Buildings cost 10% less wood and stone (rounded) | `materials: 0.10` |
| Seer | Sees 500 m further into the Mist; scouts are never lost | `sight_m: 500` |
| Rider | Armies and scouts travel 30% faster | `speed: 0.30` |

The settings are in `private.hero_settings()`. A player without a hero gets
no gift.

Notes:

- **Wayfinder:** the wider strip also counts for the walk's pay, which is per
  km walked, so a Wayfinder claims more land but earns the same per km.
- **Warlord:** the attack bonus applies to camps only, not to reclaiming
  fog with the army.
- **Rider:** the hero was drawn on a bike, but riding claims nothing (fast
  segments are ignored), so the gift is speed for armies and scouts instead.

## API

- `get_ruler()`: `{hero, title, name, canChangeHero, nextHeroChangeOn}`, or
  null before the pick. `get_economy` and `get_kingdom` include it as `ruler`.
- `set_ruler(p_hero, p_name)`: `{ok: true, ruler}`, or `{ok: false, reason}`
  with `bad_name`, or `hero_locked` and `nextHeroChangeOn`.
- `get_army`'s rules include `leadRadiusM`, `attackBonus` and `speedBonus`
  with the hero applied.
