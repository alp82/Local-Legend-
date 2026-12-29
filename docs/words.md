# Words

How the app talks to players. Use this for every text on screen, in dialogs, in
notifications and in accessibility labels.

## Voice

- **Plain and friendly.** Write the way you'd explain it to a friend. Short
  sentences, everyday words, "you" and "your".
- **Say what it does.** A description tells the player what a thing is good for,
  not a story about it.
- **Epic only for big moments:** the first look at the map, a won battle, a gold
  Legend. One line is enough.
- **Reminders may be bolder.** They have to get somebody off the couch: open with what's
  happening in the kingdom, then say what to do about it. True, and never a scolding.
- **No jokes** in descriptions, buttons or errors.
- **No text that repeats the screen.** If a number, a picture or a button already
  says it, leave the sentence out.
- **Errors say what to do next.** "Your army is out. Try again when it's home."

## One word for each thing

| Say | For | Don't say |
| --- | --- | --- |
| kingdom | everything the player has | realm, empire, territory |
| land | the ground they own | territory, ground, cells |
| new land, your land | land walked for the first time, land they already have | new ground, own land |
| Mist | what covers the map | fog |
| surge | the Mist's attack every Sunday night | siege, attack |
| the land at your edges | land the Mist can take in a surge | frontier |
| units | everyone they recruit; "units at home" for the ones that defend | soldiers, troops, garrison |
| army | the units sent out together | |
| lair | where monsters live | camp |
| loot | what a won battle brings | spoils |
| detour | the walk to a chest | offer |
| chest | what waits at the end of a detour | cache, vein |
| build, upgrade | raising a building or a mine | construction |
| lose, lost | units that don't come back | fall, fallen |
| claim | make land yours | |
| collect | take a reward | claim (for rewards) |
| level | in sentences; "Lv" only in small labels | |
| acres; m² and km² for players who pick them | sizes of land | cells, hectares |
| boss, weekend boss | the monster that comes each weekend ([bosses](bosses.md)) | raid, world boss |
| strike | one tap in a boss fight: perfect, good, grazed or missed | blow, attack |
| artifact, piece | what a boss leaves, and the three parts it comes in | relic, shard, fragment |
| merge | turn three pieces into the whole artifact, or give it a star | combine, fuse, craft |
| Legend | a long goal with bronze, silver and gold ([Legends](deeds.md)) | deed, achievement, quest |
| look | how a kingdom is shown: its color, emblem and trail ([my look](my-look.md)) | skin, theme, cosmetics |
| banner, flag | the banner stands beside the castle and carries the emblem; a flag flies on a mine | |
| trail | the line a walk draws on the map | track, path |
| reminder | the notification that calls a player back ([reminders](reminders.md)) | alert, push |

## Style

- **Sentence case** for titles and buttons: "This week's walk", not "This Week's
  Walk". The small gold headings inside cards are in capitals.
- **Names keep their capitals:** buildings (Keep, Treasury), units (Pikeman),
  heroes (Wayfinder), spells (Lure), Legends, the Mist, the Ruler, Attack and
  Defense.
- **Buttons are verbs or plain words:** "Build", "Collect", "Continue", "OK",
  "Close", "Not now", "Later".
- **Curly apostrophes and quotes** (’ “ ”).
- No emoji in sentences.

## Units

Each unit has a line for each tier in `mobile/src/lib/units.ts` (`UNIT_INFO`). It
says what the unit is good at, and no two tiers share a line.
