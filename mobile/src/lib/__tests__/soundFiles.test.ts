import { describe, expect, it, jest } from '@jest/globals';

// Every sound is a WAV a phone can play. The app swallows playback errors (lib/feedback.ts), so a
// broken file is just silence: the first ones had no 'data' chunk, and nothing ever played.

type Files = { readdirSync(dir: string): string[]; readFileSync(path: string): Uint8Array };
const { readdirSync, readFileSync } = jest.requireActual<Files>('fs');

/** From mobile/, where the tests run. */
const DIR = 'assets/sounds';

describe('sound files', () => {
  const names = readdirSync(DIR).filter((name) => name.endsWith('.wav'));

  it('are there', () => {
    expect(names).toContain('music-realm.wav');
  });

  it.each(names)('%s is a whole 16-bit WAV with something to hear', (name) => {
    const bytes = readFileSync(`${DIR}/${name}`);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(view.getUint32(4, true)).toBe(bytes.length - 8);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(bytes.length - 44);

    let peak = 0;
    for (let at = 44; at + 1 < bytes.length; at += 2) peak = Math.max(peak, Math.abs(view.getInt16(at, true)));
    expect(peak).toBeGreaterThan(3000);
  });
});
