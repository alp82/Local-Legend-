// The resources' painted pictures (scripts/cut-ui-assets.mjs), for a reward, a cost or a trade.

import type { ImageSourcePropType } from 'react-native';

import type { Resources } from '@/lib/rules.generated';

export const LOOT: Record<keyof Resources, { label: string; icon: ImageSourcePropType }> = {
  gold: { label: 'Gold', icon: require('@/assets/ui/loot-gold.png') },
  wood: { label: 'Wood', icon: require('@/assets/ui/loot-wood.png') },
  stone: { label: 'Stone', icon: require('@/assets/ui/loot-stone.png') },
  crystal: { label: 'Crystal', icon: require('@/assets/ui/loot-crystal.png') },
  gems: { label: 'Gems', icon: require('@/assets/ui/loot-gems.png') },
};
