// Synthesizes the game's music into assets/sounds/music-realm.wav (docs/sound.md): a gentle
// waltz in D Dorian, 16 bars at 78 beats a minute (about 37 s), that loops without a seam. A harp
// plays the chords throughout; from bar 5 a recorder sings the tune over a soft drum, and a low
// drone of D and A holds it all together. No recordings or licenses are involved, and the script
// always makes the same file (scripts/synth.mjs). Run from mobile/:
//   node scripts/generate-music.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { root } from './art-io.mjs';
import { NOTE, RATE, random, reverb, sound, wav } from './synth.mjs';

const BEAT = 60 / 78;
const BAR = 3 * BEAT;
const BARS = 16;
const LOOP = Math.round(BARS * BAR * RATE);
/** Notes still ringing at the end of the loop are folded back onto its start. */
const TAIL = Math.round(4 * RATE);

/** The harp's six eighth notes for each chord: a low root, then up and back down. */
const CHORDS = {
  Dm: ['D3', 'A3', 'D4', 'F4', 'A4', 'F4'],
  C: ['C3', 'G3', 'C4', 'E4', 'G4', 'E4'],
  Am: ['A2', 'E3', 'A3', 'C4', 'E4', 'C4'],
  F: ['F2', 'C3', 'F3', 'A3', 'C4', 'A3'],
  G: ['G2', 'D3', 'G3', 'B3', 'D4', 'B3'],
};
const PROGRESSION = ['Dm', 'C', 'Dm', 'Am', 'F', 'C', 'G', 'Am', 'Dm', 'C', 'Dm', 'Am', 'F', 'G', 'Am', 'Am'];

/** The tune from bar 5, as [note, beats] per bar (bars 1 to 4 are the harp alone). */
const TUNE = [
  [['A5', 1.5], ['G5', 0.5], ['F5', 1]],
  [['E5', 1], ['G5', 1], ['C6', 1]],
  [['B5', 1.5], ['A5', 0.5], ['G5', 1]],
  [['A5', 2], ['C6', 0.5], ['B5', 0.5]],
  [['D6', 1.5], ['C6', 0.5], ['A5', 1]],
  [['G5', 1], ['E5', 1], ['G5', 1]],
  [['F5', 1], ['E5', 0.5], ['D5', 0.5], ['F5', 1]],
  [['E5', 3]],
  [['C6', 1.5], ['A5', 0.5], ['C6', 1]],
  [['D6', 1], ['B5', 1], ['G5', 1]],
  [['A5', 1.5], ['B5', 0.5], ['C6', 1]],
  [['E6', 1], ['D6', 0.5], ['C6', 0.5], ['A5', 1]],
];

const s = sound((LOOP + TAIL) / RATE);
const rnd = random(78);
const human = () => (rnd() - 0.5) * 0.016;

PROGRESSION.forEach((chord, bar) => {
  const t = bar * BAR;
  CHORDS[chord].forEach((n, i) => {
    const amp = (i === 0 ? 0.34 : 0.22) * (0.9 + rnd() * 0.2);
    s.pluck(Math.max(0, t + (i * BEAT) / 2 + human()), NOTE(n), amp, 2.4, bar * 6 + i + 1);
  });
  // a soft frame drum on the first beat, once the tune has begun
  if (bar >= 4) s.drum(t, 70, 0.16, 0.3);
});

TUNE.forEach((notes, i) => {
  let t = (4 + i) * BAR;
  for (const [n, beats] of notes) {
    s.flute(t + human(), NOTE(n), beats * BEAT * 0.92, 0.075, Math.round(t * 10));
    t += beats * BEAT;
  }
});

// the drone, as long as the loop itself
const drone = sound(LOOP / RATE);
drone.drone(NOTE('D2'), 0.045);
drone.drone(NOTE('A2'), 0.03, 2);

const dry = new Float32Array(LOOP);
for (let i = 0; i < LOOP; i++) dry[i] = s.buf[i] + (i < TAIL ? s.buf[LOOP + i] : 0) + drone.buf[i];
// The room's echo runs on into the next time round: reverb over the loop twice, keep the second.
const twice = new Float32Array(LOOP * 2);
twice.set(dry);
twice.set(dry, LOOP);
const loop = reverb(twice, 0.32).subarray(LOOP);

const file = wav(loop, { peak: 0.8, loop: true });
writeFileSync(join(root, 'assets', 'sounds', 'music-realm.wav'), file);
console.log(`sounds/music-realm.wav: ${(LOOP / RATE).toFixed(2)} s, ${Math.round(file.length / 1024)} KB`);
