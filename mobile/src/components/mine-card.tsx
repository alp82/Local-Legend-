// The card for a mine tapped on the map: its painting, what it gives now (nothing until it's
// built) and once built, what it would cost to build, and why it can't be built yet (under the
// Mist, Ruler level, or later update).

import { MINE_BLURBS, mineCard } from '@/lib/mines';
import type { MineId, Resources } from '@/lib/rules.generated';

import { BuildingCard } from './building-card';
import { RESOURCES } from './game-hud';

export const MINE_ART = {
  sawmill: require('@/assets/map/sawmill-1.png'),
  quarry: require('@/assets/map/quarry-1.png'),
  goldMine: require('@/assets/map/gold-mine-1.png'),
} satisfies Record<MineId, number>;

export function MineCard({
  mine,
  siteName,
  owned,
  rulerLevel,
  balances,
  onClose,
}: {
  mine: MineId;
  siteName: string | null;
  owned: boolean;
  rulerLevel: number;
  balances: Resources | undefined;
  onClose: () => void;
}) {
  const info = mineCard(mine, owned, rulerLevel);
  const icon = RESOURCES.find((r) => r.key === info.produces)?.icon ?? null;
  return (
    <BuildingCard
      visible
      onClose={onClose}
      title={info.name}
      levelLine={info.levelLine}
      description={(siteName && owned ? `${siteName}. ` : '') + MINE_BLURBS[mine]}
      art={MINE_ART[mine]}
      cost={info.cost}
      balances={balances}
      xp={info.xp}
      yields={{ icon, text: info.yieldsLine }}
      action={{ label: info.actionLabel, onPress: () => {}, disabled: true }}
      hint={`${info.captureLine}. ${info.hint}`}
    />
  );
}
