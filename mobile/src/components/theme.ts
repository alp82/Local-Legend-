// Shared colors for the game's interface, from the design document's starting palette
// (section 22) and the kingdom mockup in UI Assets/.

export const UI = {
  /** Panels and sheets over the map. */
  ink: '#1C2340',
  /** A translucent ink for pills that float over the map or the kingdom scene. */
  panel: 'rgba(28,35,64,0.88)',
  /** Main buttons and rewards: only for things you act on or receive. */
  gold: '#E8B23A',
  /** Thin gold frames and dividers. */
  goldLine: '#C9A14A',
  /** The selected tab's tile. */
  selected: '#2D4A86',
  text: '#FFFFFF',
  muted: '#C8CCD6',
  /** Danger: a breakthrough, a weak defense. */
  ember: '#D9573B',
} as const;
