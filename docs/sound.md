# Sound and vibration

The game plays a short sound and a vibration at its reward moments, and a light tap under the
finger on its main buttons. There is no music yet.

People play this on a walk, often with their own music or a podcast on, so the sounds are
polite (`mobile/src/lib/feedback.ts`):

- They **mix with other audio** and never pause or lower it (`interruptionMode: 'mixWithOthers'`).
- They stay **quiet when the phone is on silent** (`playsInSilentMode: false`; on Android, silent
  or vibrate).
- They play **only while the app is open**: never from the background location task.
- They play at 70% volume, under the player's own audio.
- **Sounds** and **Vibration** can each be turned off on the Ruler screen ("Sound & Feel"). The
  choice is kept on the phone (`sound_off`, `haptics_off` in the local key-value table).

## The moments

| Moment | Sound | Vibration | Where |
| ------ | ----- | --------- | ----- |
| A chest opened on a walk | `chest-gold`, `chest-crystal` or `chest-gem`, by what it held | Success | `hooks/use-detours.ts`: an offer open at the last load and collected now. A chest collected while the app was in the background plays when the app comes back to the front. |
| A battle won (or land reclaimed) | `victory` | Success | `components/march-report.tsx`, as the report opens |
| A battle lost, or a trap | `defeat` | Error | `components/march-report.tsx` |
| A deed claimed | `deed` (`level-up` if it brought a Ruler level) | Success | `components/deed-won.tsx` |
| A building raised or a mine upgraded | `build` (`level-up` if it brought a Ruler level) | Medium tap | `app/(tabs)/kingdom.tsx`, `components/mine-card.tsx` |
| March out, Build, Upgrade, Claim a deed | – | Light tap | as the button is pressed |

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

Ideas for later: a soft chime when the player walks near a chest or a lair, and quiet music on
the Kingdom and Army screens (never on the map), both off when other audio is playing.
