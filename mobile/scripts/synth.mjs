// The synthesizer behind the game's sounds and music (scripts/generate-sounds.mjs,
// scripts/generate-music.mjs): instruments that add into a buffer, a small room reverb, and a WAV
// writer. Deterministic: seeded noise only.

export const RATE = 22050;
/** Partials above this are left out, so nothing folds back below the Nyquist frequency. */
const TOP = RATE * 0.45;
/** A seeded random number generator (mulberry32). */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const NOTE = (name) => {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  const steps = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * 2 ** ((steps + (Number(m[3]) - 4) * 12) / 12);
};

/** A sound being made: `seconds` long, and the instruments that add into it. */
export function sound(seconds) {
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
    /**
     * A wooden flute or recorder: a soft attack with a breathy chiff, a few harmonics, and a
     * vibrato that comes in after the note settles.
     */
    flute(t0, f, seconds, amp, seed = 3) {
      const rnd = random(seed);
      const start = at(t0);
      const release = 0.16;
      const len = Math.min(buf.length - start, Math.ceil((seconds + release * 5) * RATE));
      const k = 1 - Math.exp((-2 * Math.PI * 1800) / RATE);
      let phase = 0;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / RATE;
        const env = Math.min(1, t / 0.07) * (t > seconds ? Math.exp(-(t - seconds) / release) : 1);
        const depth = 0.005 * Math.min(1, Math.max(0, (t - 0.25) / 0.4));
        phase += (2 * Math.PI * f * (1 + depth * Math.sin(2 * Math.PI * 5 * t))) / RATE;
        let v = Math.sin(phase);
        if (f * 2 < TOP) v += 0.22 * Math.sin(2 * phase);
        if (f * 3 < TOP) v += 0.09 * Math.sin(3 * phase);
        lp += k * (rnd() * 2 - 1 - lp);
        const breath = lp * (0.12 + 0.5 * Math.exp(-t / 0.03));
        buf[start + i] += amp * env * (v + breath);
      }
    },
    /**
     * A drone held through the whole buffer, as a loop: each partial makes a whole number of cycles
     * and the slow swell repeats `swells` times, so the end runs seamlessly into the start.
     */
    drone(f, amp, swells = 4) {
      const n = buf.length;
      for (const [ratio, a] of [[1, 1], [2, 0.35], [3, 0.12]]) {
        const cycles = Math.round((f * ratio * n) / RATE);
        if ((cycles * RATE) / n > TOP) continue;
        for (let i = 0; i < n; i++) {
          const swell = 0.8 + 0.2 * Math.sin((2 * Math.PI * swells * i) / n);
          buf[i] += amp * a * swell * Math.sin((2 * Math.PI * cycles * i) / n);
        }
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
export function reverb(dry, wet = 0.2) {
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

/**
 * 16-bit mono PCM as a WAV file, peaking at `peak` (softly limited). A sound is faded out over its
 * last 30 ms; a loop isn't (`loop`), so its end runs straight into its start.
 */
export function wav(samples, { peak = 0.85, loop = false } = {}) {
  const max = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  const fade = Math.round(0.03 * RATE);
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const tail = loop ? 1 : Math.min(1, (samples.length - 1 - i) / fade);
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
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
