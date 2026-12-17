// Synthesizes the game's reward sounds into assets/sounds/ (docs/sound.md): short WAV files made
// from bells, plucked strings, brass, drums and noise (scripts/synth.mjs), with a little reverb, so no recordings or
// licenses are needed. Deterministic: the same script makes the same files. Run from mobile/:
//   node scripts/generate-sounds.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { root } from './art-io.mjs';
import { NOTE, RATE, random, reverb, sound, wav } from './synth.mjs';

const dir = join(root, 'assets', 'sounds');
mkdirSync(dir, { recursive: true });

/** Writes a sound into assets/sounds/. */
function writeWav(name, samples) {
  const file = wav(samples);
  writeFileSync(join(dir, `${name}.wav`), file);
  console.log(`sounds/${name}.wav: ${(samples.length / RATE).toFixed(2)} s, ${Math.round(file.length / 1024)} KB`);
}

/** The chest's lid thumping open: the start of every chest sound. */
function lid(s) {
  s.hit(0, 0.05, 0.5, 500);
  s.drum(0, 95, 0.45, 0.12);
}

const SOUNDS = {
  // A supply chest: the lid, then coins tumbling out and a bright chord.
  'chest-gold': () => {
    const s = sound(1.4);
    lid(s);
    const rnd = random(11);
    const pitches = ['C7', 'D7', 'E7', 'F7', 'G7'].map(NOTE);
    [0.07, 0.13, 0.18, 0.24, 0.29, 0.35, 0.43, 0.52].forEach((t, i) => s.coin(t, pitches[Math.floor(rnd() * pitches.length)] * (0.98 + rnd() * 0.04), 0.5 - i * 0.03));
    for (const n of ['C6', 'E6', 'G6']) s.bell(0.32, NOTE(n), 0.16, 0.9);
    return s.buf;
  },
  // A crystal chest: the lid, then crystal bells rising over a low ring.
  'chest-crystal': () => {
    const s = sound(1.8);
    lid(s);
    s.bell(0.05, NOTE('E5'), 0.22, 1.6);
    ['E6', 'G#6', 'B6', 'E7'].forEach((n, i) => s.bell(0.06 + i * 0.1, NOTE(n), 0.32, 1.3));
    return s.buf;
  },
  // A jeweled chest: the lid, then a quick glitter climbing to a high chord.
  'chest-gem': () => {
    const s = sound(1.5);
    lid(s);
    ['C6', 'D6', 'E6', 'G6', 'A6', 'C7', 'D7', 'E7', 'G7'].forEach((n, i) => s.bell(0.05 + i * 0.035, NOTE(n), 0.22, 0.25));
    for (const n of ['C7', 'E7', 'G7']) s.bell(0.38, NOTE(n), 0.16, 1);
    return s.buf;
  },
  // A won battle: three quick horn calls and a long chord over a drum.
  victory: () => {
    const s = sound(2.1);
    for (const t of [0, 0.15, 0.3]) s.brass(t, NOTE('G4'), 0.1, 0.35, 0.8);
    s.drum(0.48, 65, 0.6, 0.4);
    for (const [n, a] of [['C5', 0.4], ['G4', 0.3], ['E4', 0.28], ['C4', 0.25]]) s.brass(0.48, NOTE(n), 1.15, a, 1);
    for (const n of ['C6', 'E6', 'G6']) s.bell(0.52, NOTE(n), 0.1, 1.2);
    return s.buf;
  },
  // A lost battle or a trap: a low horn falling a fourth, with a muffled drum.
  defeat: () => {
    const s = sound(1.8);
    s.brass(0, NOTE('D3'), 0.45, 0.45, 0.3);
    s.brass(0.5, NOTE('A2'), 0.95, 0.5, 0.2);
    s.drum(0.5, 55, 0.45, 0.35);
    return s.buf;
  },
  // A deed earned: a harp running up into a bell chord and soft horns.
  deed: () => {
    const s = sound(2);
    ['C5', 'E5', 'G5', 'C6', 'E6'].forEach((n, i) => s.pluck(i * 0.08, NOTE(n), 0.4, 1.4, i + 1));
    for (const n of ['C6', 'E6', 'G6']) s.bell(0.42, NOTE(n), 0.18, 1.3);
    for (const n of ['C5', 'G4', 'E4']) s.brass(0.42, NOTE(n), 0.9, 0.14, 0.6);
    return s.buf;
  },
  // A building raised: two hammer knocks and a bright chime.
  build: () => {
    const s = sound(1.3);
    for (const t of [0, 0.17]) {
      s.hit(t, 0.03, 0.55, 1800, 3 + t * 10);
      s.drum(t, 180, 0.3, 0.06);
    }
    s.bell(0.38, NOTE('G5'), 0.32, 1);
    s.bell(0.38, NOTE('C6'), 0.3, 1);
    return s.buf;
  },
  // A Ruler level gained: a fast harp climb, a full horn chord and a drum, and sparkles.
  'level-up': () => {
    const s = sound(2.4);
    ['G4', 'C5', 'E5', 'G5', 'C6', 'E6', 'G6'].forEach((n, i) => s.pluck(i * 0.05, NOTE(n), 0.35, 1.2, i + 20));
    s.drum(0.38, 65, 0.55, 0.4);
    for (const n of ['C5', 'G4', 'E4', 'C4']) s.brass(0.38, NOTE(n), 1.25, 0.22, 1);
    const rnd = random(5);
    for (let i = 0; i < 8; i++) s.bell(0.42 + i * 0.08, NOTE(['C7', 'E7', 'G7', 'D7'][Math.floor(rnd() * 4)]), 0.09, 0.4);
    return s.buf;
  },
};

for (const [name, make] of Object.entries(SOUNDS)) writeWav(name, reverb(make()));
