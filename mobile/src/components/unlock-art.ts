// The picture of something a Ruler level unlocks (lib/ruler.ts): for the Ruler screen's ladder and
// the level-up card.

import type { ImageSourcePropType } from 'react-native';

import type { UnlockArt } from '@/lib/ruler';

import { BUILDING_ART } from './kingdom-scene';
import { unitArt } from './unit-art';

const CASTLE = require('@/assets/ui/icon-castle.png');
const MINE = require('@/assets/map/gold-mine-1.png');
const HAMMER = require('@/assets/ui/icon-hammer.png');

export function unlockArt(art: UnlockArt): ImageSourcePropType {
  if (art.kind === 'unit') return unitArt(art.id, art.tier ?? 1).thumb;
  if (art.kind === 'building') return BUILDING_ART[art.id]?.[1] ?? CASTLE;
  if (art.kind === 'mines') return MINE;
  return HAMMER;
}
