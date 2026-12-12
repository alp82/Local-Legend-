/** "Mon 4:00 AM" for an ISO time, or "tomorrow" when the server gave none. */
export function timeOf(iso: string | null) {
  if (!iso) return 'tomorrow';
  const d = new Date(iso);
  return d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Square meters in an acre, and in a football pitch (105 × 68 m). */
export const M2_PER_ACRE = 4046.856;
export const M2_PER_PITCH = 105 * 68;

/** Land in acres, the realm's unit: "4.2 acres" under 10, "148 acres", "1 acre". */
export function acres(m2: number): string {
  const a = m2 / M2_PER_ACRE;
  const shown = a < 10 ? Math.round(a * 10) / 10 : Math.round(a);
  if (shown === 1) return '1 acre';
  return `${shown.toLocaleString('en-US', { maximumFractionDigits: 1 })} acres`;
}

/** How many football pitches the land would cover, rounded: "about 87 football pitches". */
export function pitches(m2: number): string {
  const n = Math.round(m2 / M2_PER_PITCH);
  return n < 1 ? 'less than a football pitch' : `about ${n.toLocaleString('en-US')} football pitch${n === 1 ? '' : 'es'}`;
}
