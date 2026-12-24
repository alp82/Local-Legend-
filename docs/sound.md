# Sound and vibration

The game plays a short sound and a vibration at its reward moments, a light tap under the
finger on its main buttons, and quiet music on the Kingdom and Army tabs.

People play this on a walk, often with their own music or a podcast on, so the sounds are
polite (`mobile/src/lib/feedback.ts`):

- They **mix with other audio** and never pause or lower it (`interruptionMode: 'mixWithOthers'`).
- They **play when the phone is on silent** too (`playsInSilentMode: true`). Many players keep their
  iPhone on silent all the time, and they heard nothing when the sounds followed the switch. The
  Sounds switch in Settings is the way to mute them.
- They play **only while the app is open**: never from the background location task.
- They play at 70% volume, under the player's own audio.
- **Sounds**, **Music** and **Vibration** can each be turned off in Settings, the gear on
  the Ruler screen. The choice is kept on the phone (`sound_off`, `music_off`, `haptics_off` in the local
  key-value table).

## The moments

| Moment | Sound | Vibration | Where |
| ------ | ----- | --------- | ----- |
| A chest opened on a walk | `chest-gold`, `chest-crystal` or `chest-gem`, by what it held | Success | `components/news-card.tsx`, as the chest on the "Chest opened!" card bursts open |
| A mine captured | `deed` | Success | `components/news-card.tsx`, as the mine lands on its card |
| A Ruler level gained | `level-up` | Success | `components/level-up-card.tsx`, after whatever brought the level |
| A battle won (or land reclaimed) | `victory` | Success | `components/march-report.tsx`, as the report opens |
| A battle lost, or a trap | `defeat` | Error | `components/march-report.tsx` |
| A deed claimed | `deed` | Success | `components/deed-won.tsx` |
| A building raised or a mine upgraded | `build` | Medium tap | `app/(tabs)/kingdom.tsx`, `components/mine-card.tsx` |
| A spell cast or a beacon raised | `deed` | Success | `app/(tabs)/kingdom.tsx`, `app/(tabs)/index.tsx` |
| A trade made | `chest-gold` | Success | `app/(tabs)/kingdom.tsx` |
| A weekend boss is here, or a boss fight starts | `boss-roar` | – | `components/boss-windows.tsx`, `components/boss-fight.tsx` |
| A strike in a boss fight | `strike-perfect`, `strike` or `strike-miss`, by how it landed | Heavy, medium or light tap | `components/boss-fight.tsx`, under the finger at once (`strikeFeedback`) |
| A boss beaten, or one that got away | `victory`, `defeat` | Success, Error | `components/boss-windows.tsx` |
| Three pieces merged into an artifact | `merge`: a rising shimmer that rings out | Light tap at the burst | `components/artifacts.tsx` |
| March out, Build, Upgrade, Claim a deed | – | Light tap | as the button is pressed |

## The music

One tune, `assets/sounds/music-realm.wav`: a gentle waltz in D Dorian, 16 bars at 78 beats a
minute (about 37 s, 1.6 MB), looping without a seam. A harp plays the chords throughout; from
bar 5 a recorder plays the melody over a soft drum, and a low drone of D and A holds it together.

- It plays on the **Kingdom and Army tabs** only, with the screens that open inside them (a
  building, a unit). The map, the Ruler's screen, Settings and the welcome pages are quiet: the map
  is for walking, often with the player's own music on. Going from Kingdom to Army plays on without
  a break. Each tab asks for it while it's in front (`playMusic`).
- It plays at 60% volume and fades in and out over 1.2 s. Through a phone's speaker, which loses
  the low notes, that's about 4 dB under the game's sounds. At 30% it was 10 dB under, too faint to
  notice outdoors.
- Leaving the app or locking the phone stops it at once, so it never plays from a pocket; coming
  back fades it in again.
- After asking it to play, the game checks once a second for 5 seconds that it does, and asks again
  if not: a player still loading its file can drop the first ask.
- The phone can't tell the game whether the player's own music or podcast is playing (`expo-audio`
  has no way to ask), so it mixes under it. The **Music** switch turns it off.

`mobile/scripts/generate-music.mjs` synthesizes it with the same instruments as the sounds
(`scripts/synth.mjs`), plus a recorder and a drone. Notes still ringing at the end of the loop,
and the room's echo, are folded back onto its start, so the loop never clicks. Run it from
`mobile/` after changing it:

```bash
node scripts/generate-music.mjs
```

## The sounds

`mobile/scripts/generate-sounds.mjs` synthesizes them into `mobile/assets/sounds/` as short mono
WAV files (22 kHz, 16-bit, about 640 KB in all): bells, plucked strings, brass, drums and noise,
with a little reverb. No recordings or licenses are involved, and the script always makes the
same files. Run it from `mobile/` after changing it:

```bash
node scripts/generate-sounds.mjs
```

To replace one with a recorded or commissioned sound, put a WAV (or MP3/M4A, changing the
`require` in `lib/feedback.ts`) of the same name in `assets/sounds/` and keep it short (under
2.5 s) and quiet at the end.

## Native libraries

Sound uses `expo-audio` and vibration `expo-haptics`. They are native modules, so adding them
changed the app's runtime fingerprint: the testers need a new build before over-the-air updates
reach them again ([deploy.md](deploy.md), "After a native change"). `expo-audio`'s config plugin
is set to ask for no microphone and no background playback (`app.json`).

Ideas for later: a soft chime when the player walks near a chest or a lair, off when other audio
is playing; more tunes, one per tab or season.
