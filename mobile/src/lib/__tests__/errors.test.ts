import { describe, expect, it } from '@jest/globals';

import { errorText, NO_CONNECTION } from '../errors';

describe('errorText', () => {
  it('reads an Error, and the plain object Supabase returns', () => {
    expect(errorText(new Error('That name is taken.'))).toBe('That name is taken.');
    expect(errorText({ message: 'permission denied', code: '42501', details: null })).toBe('permission denied');
    expect(errorText('odd')).toBe('odd');
  });

  it('says so in plain words when there is no connection', () => {
    expect(errorText(new TypeError('Network request failed'))).toBe(NO_CONNECTION);
    expect(errorText({ message: 'TypeError: Network request failed', code: '' })).toBe(NO_CONNECTION);
    expect(errorText(new Error('Failed to send a request to the Edge Function'))).toBe(NO_CONNECTION);
    expect(errorText(new Error('The Internet connection appears to be offline.'))).toBe(NO_CONNECTION);
  });

  it('keeps a slow query on the server apart from a lost connection', () => {
    expect(errorText({ message: 'canceling statement due to statement timeout' })).toBe('canceling statement due to statement timeout');
  });
});
