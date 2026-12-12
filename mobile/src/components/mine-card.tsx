// The card for a mine tapped on the map: its painting, what it makes now and at its next level,
// what upgrading costs, and Upgrade. A mine of the player's loads its level from the server
// (get_mine); Upgrade spends one of the day's constructions (upgrade_mine).

import { useEffect, useState } from 'react';

import type { Economy } from '@/lib/economyApi';
import type { HeroId } from '@/lib/heroes';
import { formatResources } from '@/lib/kingdom';
import { MINE_BLURBS, mineCard } from '@/lib/mines';
import { fetchMine, type MineInfo, upgradeMine, type UpgradeMineResult } from '@/lib/minesApi';
import type { MineId, Resources } from '@/lib/rules.generated';
import { celebrate, tap } from '@/lib/feedback';
import { timeOf } from '@/lib/format';

import { BuildingCard } from './building-card';
import { RESOURCES } from './game-hud';

export const MINE_ART = {
  sawmill: require('@/assets/map/sawmill-1.png'),
  quarry: require('@/assets/map/quarry-1.png'),
  goldMine: require('@/assets/map/gold-mine-1.png'),
} satisfies Record<MineId, number>;

function upgradeOutcome(r: UpgradeMineResult, name: string): string {
  if (r.ok) return `${name} level ${r.level}: +${r.outputPerDay} a day. +${r.xp} XP${r.levelUp ? ` · Ruler level ${r.rulerLevel}!` : ''}`;
  switch (r.reason) {
    case 'not_owned':
      return 'This mine is no longer on your land.';
    case 'already_built':
    case 'not_next_level':
      return `${name} is already level ${r.level}.`;
    case 'max_level':
      return `${name} is at its top level.`;
    case 'ruler_level':
      return `Level ${r.level} needs Ruler level ${r.required}.`;
    case 'keep_level':
      return `Level ${r.level} needs Keep level ${r.required}.`;
    case 'daily_limit':
      return `Today's constructions are used. Next ${timeOf(r.nextBuildAt)}.`;
    case 'not_enough':
      return `Missing ${formatResources(r.missing)}.`;
  }
}

export function MineCard({
  mine,
  siteId,
  siteName,
  owned,
  rulerLevel,
  hero,
  balances,
  onEconomy,
  onClose,
}: {
  mine: MineId;
  siteId: string;
  siteName: string | null;
  owned: boolean;
  rulerLevel: number;
  hero?: HeroId | null;
  balances: Resources | undefined;
  /** The economy after an upgrade spent from it. */
  onEconomy: (economy: Economy) => void;
  onClose: () => void;
}) {
  const [info, setInfo] = useState<MineInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!owned) return;
    let alive = true;
    fetchMine(siteId)
      .then((m) => alive && setInfo(m))
      .catch((e: unknown) => alive && setMessage(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [owned, siteId]);

  const card = mineCard(
    mine,
    info?.owned ?? owned,
    rulerLevel,
    info
      ? { level: info.level, keepLevel: info.keepLevel, constructionOpen: info.construction.open, balances, hero }
      : undefined,
  );
  const icon = RESOURCES.find((r) => r.key === card.produces)?.icon ?? null;
  const loading = owned && !info;

  async function upgrade(level: number) {
    setBusy(true);
    tap();
    try {
      const r = await upgradeMine(siteId, level);
      if (r.ok) celebrate(r.levelUp ? 'levelUp' : 'build');
      setInfo(r.mineState);
      onEconomy(r.economy);
      setMessage(upgradeOutcome(r, card.name));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const to = card.upgradeTo;
  return (
    <BuildingCard
      visible
      onClose={onClose}
      title={card.name}
      levelLine={loading ? 'Yours' : card.levelLine}
      description={(siteName && owned ? `${siteName}. ` : '') + MINE_BLURBS[mine]}
      art={MINE_ART[mine]}
      cost={card.cost}
      balances={balances}
      xp={card.xp}
      yields={{ icon, text: card.yieldsLine }}
      action={{
        label: loading ? 'Loading…' : card.actionLabel,
        onPress: () => to !== null && upgrade(to),
        disabled: busy || loading || to === null,
      }}
      hint={[message, `${card.captureLine}. ${card.hint}`].filter(Boolean).join('\n')}
    />
  );
}
