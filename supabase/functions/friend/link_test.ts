import { appLink } from './link.ts';

function check(path: string, expected: string | null) {
  const got = appLink(path);
  if (got !== expected) throw new Error(`${path}: expected ${expected}, got ${got}`);
}

Deno.test('an invite link opens the app at its code', () => {
  check('/friend/K7QM4XRP', 'locallegend://friend/K7QM4XRP');
  check('/functions/v1/friend/K7QM4XRP/', 'locallegend://friend/K7QM4XRP');
  check('/friend/k7qm-4xrp', 'locallegend://friend/K7QM4XRP');
});

Deno.test('anything else leads nowhere', () => {
  check('/friend', null);
  check('/friend/', null);
  check('/friend/K7QM4XR', null);
  check('/friend/K7QM4XR0', null);
  check('/friend/https%3A%2F%2Fexample.com', null);
  check('/friend/%E0%A4%A', null);
});
