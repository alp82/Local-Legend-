// What went wrong, in words for the player. Supabase hands back plain objects as well as Errors, and
// what a phone says without a connection ("TypeError: Network request failed") helps nobody on a walk.

export const NO_CONNECTION = 'No connection right now. Try again once you’re online.';

const OFFLINE =
  /network request failed|failed to fetch|fetch failed|failed to send a request|network error|network connection|internet connection|unable to resolve host|timed out/i;

export function errorText(e: unknown): string {
  const text = e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e);
  return OFFLINE.test(text) ? NO_CONNECTION : text;
}
