import { afterEach, expect, jest, test } from '@jest/globals';

import { needsPreviewApk } from '../previewUpdate';

afterEach(() => { jest.restoreAllMocks(); });

test('only a different valid published runtime prompts an install', async () => {
  const current = 'a'.repeat(40);
  const signal = new AbortController().signal;
  const fetch = jest.spyOn(globalThis, 'fetch');
  for (const [body, ok, expected] of [
    [current + '\n', true, false],
    ['b'.repeat(40) + '\n', true, true],
    ['b'.repeat(40), false, false],
    ['<html>error</html>', true, false],
  ] as const) {
    fetch.mockResolvedValueOnce({ ok, text: async () => body } as Response);
    expect(await needsPreviewApk(current, signal)).toBe(expected);
  }
});
