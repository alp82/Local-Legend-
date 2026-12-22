/** "Mon 4:00 AM" for an ISO time, or "tomorrow" when the server gave none. */
export function timeOf(iso: string | null) {
  if (!iso) return 'tomorrow';
  const d = new Date(iso);
  return d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Square meters in an acre. */
export const M2_PER_ACRE = 4046.856;

/** How the player likes to see land (hooks/use-land-unit.ts). */
export type LandUnit = 'acres' | 'metric';

/** Land in acres: "4.2 acres" under 10, "148 acres", "1 acre". */
function acres(m2: number): string {
  const a = m2 / M2_PER_ACRE;
  const shown = a < 10 ? Math.round(a * 10) / 10 : Math.round(a);
  if (shown === 1) return '1 acre';
  return `${shown.toLocaleString('en-US', { maximumFractionDigits: 1 })} acres`;
}

/** From this much land on, in m², it's said in square kilometers. */
const KM2_FROM = 100_000;

/** Land in square meters while it's small, then square kilometers: "17,000 m²", "0.6 km²", "1.41 km²". */
function metric(m2: number, spoken: boolean): string {
  const [m, km] = spoken ? ['square meters', 'square kilometers'] : ['m²', 'km²'];
  // Three figures are plenty: each street walked still shows.
  const n = Number(m2.toPrecision(3));
  if (n < KM2_FROM) return `${Math.round(n).toLocaleString('en-US')} ${m}`;
  return `${(n / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${km}`;
}

/** How much land it is, in the player's unit. */
export function landSize(m2: number, unit: LandUnit): string {
  return unit === 'acres' ? acres(m2) : metric(m2, false);
}

/** The same, for a screen reader. */
export function landSpoken(m2: number, unit: LandUnit): string {
  return unit === 'acres' ? acres(m2) : metric(m2, true);
}
