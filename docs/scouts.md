# Watchtower scouts

A built Watchtower lets the player hire scouts and send each into the Mist in
one of 8 compass directions. A scout walks out and back in real time, and
their report says what they found in that direction: Mist camps (which then
show on the map), mines under the Mist, and a small find. Some scouts never
come back.

The SQL lives in `supabase/migrations/*_watchtower_scouts.sql`, and the tests
in `supabase/tests/scouts_test.sql`. The app shows the scouts on the
Watchtower's screen (`mobile/src/app/(tabs)/kingdom.tsx`,
`mobile/src/components/scouts.tsx`).

The server is the authority for every scout and report. The app shows what
it returns.

## Scouts

| Watchtower level | Scouts |
| ---------------- | ------ |
| 1, 2 | 1 |
| 3, 4 | 2 |
| 5 to 7 | 3 |

- **Range:** every scout goes 1 km, whatever the Watchtower's level. Higher
  levels bring more scouts and bigger finds.
- **Hiring:** 150 gold a mission, paid when the scout leaves.
- **The trip:** 1 km out and back at 6 km/h: 20 minutes.
- **One direction per scout:** N, NE, E, SE, S, SW, W or NW. A scout covers
  the 45° wedge centered on it, from home out to 1 km.
- **Each direction once a week:** after a scout is sent one way, that
  direction can't be scouted again for 7 days from when they left; nothing
  new turns up that way sooner. A scout lost in the Mist saw nothing, so
  their direction opens again once they're lost.

## The report

When a scout is back (settled by the next `get_kingdom`, `get_army`, or
`send_scout`):

- **Camps:** today's Mist camps in the wedge are now scouted. What a lair
  hides is another matter: the Watchtower's level decides how sure the camp
  card can be (see [Scenarios](camps.md#scenarios)).
- **Mines:** up to 5 mines (`sites` of kind `mine`) in the wedge, nearest
  first, with their names.
- **A find:** 50 to 200 gold, × (1 + 0.25 × (Watchtower level − 1)), rounded
  to tens, and a crystal 20% of the time. Paid once per mission (ledger reason
  `scout`, the mission id as ref; hiring is `hire:<request id>`).
- **Lost:** 10% of scouts never come back: no report and no find, and the
  hiring gold is gone.

Every chance is a hash of the mission's request id, so a report can't change
when it's read again.

## Hidden camps

Since scouts arrived, Mist camps (see [Camps](camps.md)) are hidden until
found:

- **Raiders** (tier 1, near home) always show.
- **A warband or stronghold** shows once a scout found it, or when it's inside
  the Watchtower's sight into the Mist (its `mistSightM`: 200 m at level 1,
  +100 m a level), or once the army has marched on it.

The server doesn't refuse a raid on a hidden camp; the app just can't see one.

## In the app

The Watchtower's screen has a **Scouts** section:

- **Send a scout:** scouts home, the cost, the range and the trip time. It
  opens a compass with 8 directions; the ones scouted this week are grey,
  with the day each opens again. The castle on the map sends them too: tap it
  and pick **Send a scout** (`mobile/src/hooks/use-scouts.ts`), and its panel
  says who's out and when they're back.
- **Scouts out:** each with its direction and when it's back.
- **The last 5 reports:** one line on what each found, or "Lost in the Mist".
  A report opens under the scout's painting (`mobile/assets/scouts/scout-report.webp`)
  with the camps found (now on the map), the mines seen, and the find.
- **When a scout comes back,** their report pops up once, on the map or the
  Kingdom tab (on the Watchtower's screen if it's open). The app asks the
  server again a moment after the next scout is due (`nextScoutBackAt`
  from `get_news`), and whenever the screen or the app comes back. On the map,
  closing the report loads the lairs it found.

## API

| Function | What it does |
| -------- | ------------ |
| `send_scout(p_direction, p_request_id)` | Hires a scout and sends them, once per request id. Failures: `needs_watchtower`, `no_home`, `scouted` (that direction this week, with `until`), `no_scouts` (with `nextBackAt`), `not_enough` (with `missing`). Returns the scouts and the economy too. |
| `get_kingdom()` | Now also brings scouts back and returns `scouts`: `{total, out, costGold, rangeM, tripMinutes, scouted, missions, reports}`; `scouted` is `{direction: when it opens again}`. |
| `get_news()` | Brings scouts back first, then lists the scouts back in the last 7 days (`scouts`, each with its report) and `nextScoutBackAt`. |
| `get_army()` | Brings scouts back first, so the camps they found show. |

## Values the sheet doesn't give

Every number on this page is a placeholder in `private.scout_settings()`:
scouts by level, the cost, the range and its growth, the speed, the wedge,
the lost chance, the find and its growth, the crystal chance, and the mines
listed.

## Not done yet

- Seen fog: the scouted wedge showing a thinner Mist on the map.
- Relic rumors and other finds.
