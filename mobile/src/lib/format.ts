/** "Mon 4:00 AM" for an ISO time, or "tomorrow" when the server gave none. */
export function timeOf(iso: string | null) {
  if (!iso) return 'tomorrow';
  const d = new Date(iso);
  return d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}
