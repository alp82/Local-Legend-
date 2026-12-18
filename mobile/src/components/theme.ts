// The game's one look, taken from the painted building screen (UI Assets/Template - building
// screen.png): deep blue-navy panels, thin gold frames, cream titles, and a blue button with a
// gold rim. Every screen and card draws from these; components/ui.tsx has the shared pieces.

import { Platform } from 'react-native';

export const UI = {
  // Surfaces, deepest first.
  /** Full-screen backgrounds: the building screen's navy. */
  night: '#0B1B31',
  /** Panels, sheets, cards and the tab bar. */
  ink: '#14293F',
  /** A box inside a panel: a row, a stat, a cost. */
  raised: '#1D3653',
  /** A recessed well inside a panel: the cost row, a stat value. */
  well: '#0D1F33',
  /** Pills and bars floating over the map or the kingdom scene. */
  panel: 'rgba(16,36,58,0.86)',
  /** Behind every card that opens over a screen. */
  scrim: 'rgba(2,7,16,0.78)',

  // Frames.
  /** Thin gold frames and dividers. */
  line: 'rgba(201,161,74,0.55)',
  /** Fainter frames: inner boxes and pills. */
  lineSoft: 'rgba(201,161,74,0.28)',
  /** A solid gold frame: a selected or important card. */
  goldLine: '#C9A14A',

  // Text.
  /** Titles and the numbers that matter. */
  cream: '#F6E7C1',
  /** Body text. */
  text: '#E6EAF2',
  /** Supporting text. */
  muted: '#A3ACC0',
  /** Disabled text. */
  faint: '#66708A',

  // Accents.
  /** The main button: the painted screen's blue, with a gold rim. */
  action: '#0E5AA6',
  actionPressed: '#0A4686',
  /** Rewards, XP, and the selected tab. */
  gold: '#E8B23A',
  /** Levels and section labels; the bright rim of the cards' main button, plate and ✕. */
  goldText: '#E8C46A',
  /** Can do now, the next level, a surge held. */
  good: '#8CE08A',
  /** Missing, a breakthrough: text. */
  bad: '#FF8A75',
  /** Danger fills: a breakthrough, a weak defense. */
  ember: '#D9573B',
  /** Spells and magic. */
  magic: '#A77BE8',
  /** Deed medals: bronze and silver (a gold medal is `gold`). */
  bronze: '#C9824E',
  silver: '#C9D1DC',
} as const;

/** Titles use the platform's serif; everything else the system font. */
export const FONT = {
  title: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }),
} as const;

export const RADIUS = { card: 16, box: 12, button: 12, pill: 999 } as const;
