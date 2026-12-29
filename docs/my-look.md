# My look

Players choose how their kingdom looks. It's free, everything is open from the
start, and nothing in the game depends on it. The screen opens from the Ruler
screen ("My look").

## What there is to pick

| Choice | Where it shows | Who sees it |
| --- | --- | --- |
| **Kingdom color**, 9 | The glow along the border of your land, the flags on your mines, and your banner | You and your friends |
| **Emblem**, 12 | The banner beside your castle | You and your friends |
| **Trail**, 6 | The line a walk draws on the map | Only you |

Everyone starts with gold, the crown and the amber trail, which is how the map
looked before.

The emblems are gold heraldry: the crown, lion, swords, castle, helmet, stallion,
halberd, lily, wings, flame and star of the units' armor and shields, and the
app's winged sneaker. They're cut from the paintings in `UI Assets/` and turned
to the same gold, so they belong together and to the rest of the game. The
banner is quilted cloth in deep colors, with a braided gold edge and tassels.

The screen keeps a small picture of the map at the top that shows every choice
at once. There's no Save button: a tap is saved.

## Friends

A friend's land, castle and place in the friends list show in the color they
picked, with their banner. Two rules keep kingdoms apart:

- A friend whose color is the same as yours shows in another one on your map.
- A friend who hasn't picked one gets a color by their place in the list.

Friends' land always has a dashed border and yours never does. Unlike the rest of
[what friends see](friends.md), the look is as it is now, not from the day's
picture. A hidden kingdom hides it too.

## How it works

- `mobile/src/lib/look.ts` has the choices, and what each color and trail is
  made of. `private.look_choices()` has the same lists on the server; a test
  compares them.
- `mobile/src/hooks/use-look.ts` keeps one copy for the whole app and on the
  phone, so the map starts in the right colors. A choice made without a
  connection is sent the next time.
- `supabase/migrations/20261229090000_my_look.sql` has the table
  `player_looks`, `get_look` and `set_look`, and adds `look` to
  `get_friends`. Tests: `supabase/tests/my_look_test.sql`.
- `supabase/migrations/20270101090000_heraldry.sql` has the emblems of today.
  Pine, Mountain and Moon are gone: the app draws the lily, the castle and the
  star for them (`OLD_EMBLEMS`), and the server still takes them from older apps.
- `mobile/scripts/generate-look-art.mjs` paints the banners, the emblems and
  the mines' flags in every color.

## Adding a choice

1. Add it to `look.ts`, and for an emblem the part of a painting it's cut from to
   `PIECES` in `generate-look-art.mjs`.
2. For a color or an emblem, run `node scripts/generate-look-art.mjs` in
   `mobile/` (well under a minute; `--preview` writes pictures of them all) and list
   the new files in `components/banner-art.ts`.
3. Replace `private.look_choices()` in a new migration, with the ids in the
   same order, and the old emblems after them.

An app that doesn't know a choice yet shows the first one in its place.

## Not yet

The invite picture (the kingdom card) still draws the land in gold.
