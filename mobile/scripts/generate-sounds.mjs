// Synthesizes the game's reward sounds into assets/sounds/ (docs/sound.md): short WAV files made
// from bells, plucked strings, brass, drums and noise, with a little reverb, so no recordings or
// licenses are needed. Deterministic: the same script makes the same files. Run from mobile/:
//   node scripts/generate-sounds.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { root } from './art-io.mjs';

const RATE = 22050;
/** Partials above this are left out, so nothing folds back below the Nyquist frequency. */
const TOP = RATE * 0.45;
const dir = join(root, 'assets', 'sounds');
mkdirSync(dir, { recursive: true });

/** A seeded random number generator (mulberry32). */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOTE = (name) => {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  const steps = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * 2 ** ((steps + (Number(m[3]) - 4) * 12) / 12);
};

/** A sound being made: `seconds` long, and the instruments that add into it. */
function sound(seconds) {
  const buf = new Float32Array(Math.ceil(seconds * RATE));
  const at = (t) => Math.round(t * RATE);

  /** Sine partials [ratio, amplitude, decay share], each fading on its own. */
  function partials(t0, f, amp, tau, parts, attack = 0.003) {
    const start = at(t0);
    for (const [ratio, a, share] of parts) {
      const fr = f * ratio;
      if (fr > TOP) continue;
      const decay = tau * share;
      const len = Math.min(buf.length - start, Math.ceil(decay * 7 * RATE));
      for (let i = 0; i < len; i++) {
        const t = i / RATE;
        const env = Math.min(1, t / attack) * Math.exp(-t / decay);
        buf[start + i] += amp * a * env * Math.sin(2 * Math.PI * fr * t);
      }
    }
  }

  return {
    buf,
    /** A struck bell or crystal: inharmonic partials, the high ones dying first. */
    bell(t0, f, amp, tau = 1.2) {
      partials(t0, f, amp, tau, [
        [1, 1, 1],
        [2, 0.45, 0.6],
        [2.76, 0.35, 0.45],
        [5.4, 0.18, 0.25],
        [8.93, 0.08, 0.15],
      ]);
    },
    /** A coin landing: a bright metallic ping. */
    coin(t0, f, amp) {
      partials(t0, f, amp, 0.16, [
        [1, 1, 1],
        [2.4, 0.6, 0.55],
        [3.9, 0.35, 0.35],
        [6.2, 0.2, 0.2],
      ], 0.001);
    },
    /** A plucked string (Karplus-Strong): a harp or lute note. */
    pluck(t0, f, amp, seconds = 1.2, seed = 1) {
      const rnd = random(seed);
      const n = Math.max(2, Math.round(RATE / f));
      const line = Float32Array.from({ length: n }, () => rnd() * 2 - 1);
      const start = at(t0);
      const len = Math.min(buf.length - start, Math.ceil(seconds * RATE));
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const k = i % n;
        const v = line[k];
        line[k] = 0.996 * 0.5 * (v + line[(k + 1) % n]);
        // A gentle low-pass, so the string sounds warm rather than buzzy.
        prev += 0.5 * (v - prev);
        buf[start + i] += amp * prev * Math.min(1, (len - i) / (0.05 * RATE));
      }
    },
    /** A brass note: harmonics that brighten as it swells, with a slow vibrato. */
    brass(t0, f, seconds, amp, bright = 1) {
      const start = at(t0);
      const len = Math.min(buf.length - start, Math.ceil((seconds + 0.15) * RATE));
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const t = i / RATE;
        const swell = Math.min(1, t / 0.05) * (t > seconds ? Math.exp(-(t - seconds) / 0.05) : 1);
        const vib = 1 + (t > 0.15 ? 0.003 * Math.sin(2 * Math.PI * 5.2 * t) : 0);
        phase += (2 * Math.PI * f * vib) / RATE;
        let v = 0;
        for (let h = 1; h <= 10 && f * h < TOP; h++) {
          const comeIn = Math.min(1, t / (0.02 + 0.012 * h));
          v += (Math.sin(phase * h) / h ** (1.6 - 0.5 * bright)) * comeIn;
        }
        buf[start + i] += amp * 0.5 * swell * v;
      }
    },
    /** A drum: a low sine falling in pitch as it fades. */
    drum(t0, f, amp, tau = 0.25) {
      const start = at(t0);
      const len = Math.min(buf.length - start, Math.ceil(tau * 6 * RATE));
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const t = i / RATE;
        phase += (2 * Math.PI * f * (1 + 0.6 * Math.exp(-t / 0.04))) / RATE;
        buf[start + i] += amp * Math.min(1, t / 0.002) * Math.exp(-t / tau) * Math.sin(phase);
      }
    },
    /** A knock or thud: noise through a low-pass, dying fast. */
    hit(t0, seconds, amp, cutoff, seed = 7) {
      const rnd = random(seed);
      const start = at(t0);
      const len = Math.min(buf.length - start, Math.ceil(seconds * 5 * RATE));
      const k = 1 - Math.exp((-2 * Math.PI * cutoff) / RATE);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp += k * (rnd() * 2 - 1 - lp);
        buf[start + i] += amp * 3 * lp * Math.exp(-i / RATE / seconds);
      }
    },
  };
}

/** A small room (Schroeder: four combs, two all-passes), mixed in under the dry sound. */
function reverb(dry, wet = 0.2) {
  const scale = RATE / 44100;
  const combs = [1116, 1188, 1277, 1356].map((d) => ({ line: new Float32Array(Math.round(d * scale)), i: 0, lp: 0 }));
  const passes = [556, 441].map((d) => ({ line: new Float32Array(Math.round(d * scale)), i: 0 }));
  const out = new Float32Array(dry.length);
  for (let n = 0; n < dry.length; n++) {
    let sum = 0;
    for (const c of combs) {
      const y = c.line[c.i];
      c.lp = y * 0.7 + c.lp * 0.3;
      c.line[c.i] = dry[n] * 0.25 + c.lp * 0.8;
      c.i = (c.i + 1) % c.line.length;
      sum += y;
    }
    for (const p of passes) {
      const y = p.line[p.i];
      p.line[p.i] = sum + y * 0.5;
      p.i = (p.i + 1) % p.line.length;
      sum = y - sum * 0.5;
    }
    out[n] = dry[n] + wet * sum;
  }
  return out;
}

/** Writes 16-bit mono PCM, peaking at `peak`, faded out over its last 30 ms. */
function writeWav(name, samples, peak = 0.85) {
  const max = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  const fade = Math.round(0.03 * RATE);
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const tail = Math.min(1, (samples.length - 1 - i) / fade);
    const v = Math.tanh((samples[i] / max) * peak * 1.1) * tail;
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVE', 8);
  head.write('fmt ', 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.writeUInt32LE(36 + data.length, 40);
  writeFileSync(join(dir, `${name}.wav`), Buffer.concat([head, data]));
  console.log(`sounds/${name}.wav: ${(samples.length / RATE).toFixed(2)} s, ${Math.round((44 + data.length) / 1024)} KB`);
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
