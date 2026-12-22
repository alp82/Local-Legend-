// The card for a mine of the player's tapped on the map: its painting, what it makes now and at its
// next level, what upgrading costs, and Upgrade. Its level comes from the server (get_mine);
// Upgrade spends one of the day's constructions (upgrade_mine). A mine still under the Mist is a
// "?" with its own card (MysteryCard in map-reveal.tsx).

import { useEffect, useState } from 'react';

import type { Economy } from '@/lib/economyApi';
import { errorText } from '@/lib/errors';
import type { HeroId } from '@/lib/heroes';
import { formatResources } from '@/lib/kingdom';
import { MINE_BLURBS, mineCard, mineLook } from '@/lib/mines';
import { fetchMine, type MineInfo, upgradeMine, type UpgradeMineResult } from '@/lib/minesApi';
import type { MineId, Resources } from '@/lib/rules.generated';
import { celebrate, tap } from '@/lib/feedback';
import { timeOf } from '@/lib/format';

import { BuildingCard } from './building-card';
import { RESOURCES } from './game-hud';
import { type NewLook, NewLookCard } from './new-look-card';

/** Each mine's three paintings; see mineLook. */
const MINE_ART = {
  sawmill: {
    1: require('@/assets/map/sawmill-1.png'),
    2: require('@/assets/map/sawmill-2.png'),
    3: require('@/assets/map/sawmill-3.png'),
  },
  quarry: {
    1: require('@/assets/map/quarry-1.png'),
    2: require('@/assets/map/quarry-2.png'),
    3: require('@/assets/map/quarry-3.png'),
  },
  goldMine: {
    1: require('@/assets/map/gold-mine-1.png'),
    2: require('@/assets/map/gold-mine-2.png'),
    3: require('@/assets/map/gold-mine-3.png'),
  },
} satisfies Record<MineId, Record<1 | 2 | 3, number>>;

/** A mine's painting at a level. */
export function mineArt(mine: MineId, level = 1): number {
  return MINE_ART[mine][mineLook(mine, level)];
}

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
      return `You’ve used today’s builds. Next one ${timeOf(r.nextBuildAt)}.`;
    case 'not_enough':
      return `Missing ${formatResources(r.missing)}.`;
  }
}

export function MineCard({
  mine,
  siteId,
  siteName,
  rulerLevel,
  hero,
  balances,
  level,
  onEconomy,
  onLevel,
  onClose,
}: {
  mine: MineId;
  siteId: string;
  siteName: string | null;
  rulerLevel: number;
  hero?: HeroId | null;
  balances: Resources | undefined;
  /** The level the map knows it at, until the server's answer comes. */
  level: number;
  /** The economy after an upgrade spent from it. */
  onEconomy: (economy: Economy) => void;
  /** The level after an upgrade, for the map to show its new look at once. */
  onLevel: (level: number) => void;
  onClose: () => void;
}) {
  const [info, setInfo] = useState<MineInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  /** An upgrade that changed the mine's painting. */
  const [grown, setGrown] = useState<NewLook | null>(null);

  useEffect(() => {
    let alive = true;
    fetchMine(siteId)
      .then((m) => alive && setInfo(m))
      .catch((e: unknown) => alive && setMessage(errorText(e)));
    return () => {
      alive = false;
    };
  }, [siteId]);

  const card = mineCard(
    mine,
    info?.owned ?? true,
    rulerLevel,
    info
      ? { level: info.level, keepLevel: info.keepLevel, constructionOpen: info.construction.open, balances, hero }
      : undefined,
  );
  const icon = RESOURCES.find((r) => r.key === card.produces)?.icon ?? null;
  const loading = !info;

  async function upgrade(level: number) {
    setBusy(true);
    tap();
    try {
      const r = await upgradeMine(siteId, level);
      if (r.ok) celebrate('build');
      setInfo(r.mineState);
      if (r.ok) onLevel(r.level);
      if (r.ok && mineLook(mine, r.level) !== mineLook(mine, r.level - 1)) {
        setGrown({ name: card.name, level: r.level, before: mineArt(mine, r.level - 1), after: mineArt(mine, r.level) });
      }
      onEconomy(r.economy);
      setMessage(upgradeOutcome(r, card.name));
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const to = card.upgradeTo;
  return (
    <>
      <BuildingCard
        onClose={onClose}
        title={card.name}
        levelLine={loading ? 'Yours' : card.levelLine}
        description={(siteName ? `${siteName}. ` : '') + MINE_BLURBS[mine]}
        art={mineArt(mine, info?.level ?? level)}
        cost={card.cost}
        balances={balances}
        xp={card.xp}
        yields={{ icon, text: card.yieldsLine }}
        action={{
          label: loading ? 'Loading…' : card.actionLabel,
          onPress: () => to !== null && upgrade(to),
          disabled: busy || loading || to === null,
        }}
        message={message}
        hint={[card.captureLine, card.hint].filter(Boolean).join(' ') || null}
      />
      {grown && <NewLookCard look={grown} onClose={() => setGrown(null)} />}
    </>
  );
}
