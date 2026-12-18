// What a new building lets the player do, said once when its first level is built
// (components/building-unlock-card.tsx, docs/tutorial.md). Numbers come from the rules, so the
// card says what level 1 really gives.

import { rules, type BuildingId } from './rules.generated';

const fmt = new Intl.NumberFormat('en-US');
const pct = (v: number) => `${Math.round(v * 100)}%`;

export type BuildingUnlock = {
  /** What the player can do now, one thing a line, most important first. */
  lines: string[];
  /** The button that opens the building to do it, or null when there's nothing to tap. */
  action: string | null;
};

/** The card for a building's first level; null for the Keep, which every player starts with. */
export function buildingUnlock(building: BuildingId): BuildingUnlock | null {
  const b = rules.buildings;
  switch (building) {
    case 'keep':
      return null;
    case 'treasury': {
      const fx = b.treasury.levels[0].effects;
      return {
        lines: [
          `It holds ${fmt.format(fx.goldCap)} gold, ${fmt.format(fx.woodCap)} wood and ${fmt.format(fx.stoneCap)} stone.`,
          'From now on, walks pay up to what it holds: upgrade it to keep more.',
        ],
        action: null,
      };
    }
    case 'walls':
      return {
        lines: [
          `Your Walls add ${fmt.format(b.walls.levels[0].effects.defense)} Defense when the Mist surges on Sunday night.`,
          'Each level adds more. Soldiers at home add theirs too.',
        ],
        action: 'See this week’s Mist',
      };
    case 'barracks':
      return {
        lines: ['Recruit Pikemen: sturdy soldiers who defend your land and raid lairs.', 'New recruits arrive every week, more with each level.'],
        action: 'Recruit Pikemen',
      };
    case 'archeryRange':
      return {
        lines: ['Recruit Archers: they strike hard, and the Mist never kills them on a march.'],
        action: 'Recruit Archers',
      };
    case 'watchtower': {
      const fx = b.watchtower.levels[0].effects;
      return {
        lines: [
          'Send scouts into the Mist: each one explores a direction and brings back lairs, mines and treasure.',
          `You see ${fmt.format(fx.mistSightM)} m into the Mist, and get ${fx.offersPerDay} detour offers a day.`,
          `Your defense against surges grows by ${pct(fx.defenseBonus)}.`,
        ],
        action: 'Send a scout',
      };
    }
    case 'tavern':
      return {
        lines: [`${pct(b.tavern.levels[0].effects.gemOfferShare)} of your detour offers now pay gems.`, 'Upgrade it for richer offers and free rerolls.'],
        action: null,
      };
    case 'stable':
      return {
        lines: [`Knights train here from Stable level ${rules.units.knight.buildingLevel}: fast riders who hit hard.`],
        action: 'See the Stable',
      };
    case 'mageGuild': {
      const spells = Object.values(rules.spells).filter((s) => s.mageGuildLevel <= 1);
      return {
        lines: [
          `You can cast ${spells.map((s) => s.name).join(' and ')} now, and learn a new spell with each level.`,
          `Battlemages train here from level ${rules.units.battlemage.buildingLevel}.`,
        ],
        action: 'See your spells',
      };
    }
    case 'tradingPost':
      return {
        lines: ['Trade one resource for another.', `${b.tradingPost.levels[0].effects.freeTicketsPerWeek} free trade tickets arrive every week.`],
        action: 'Trade',
      };
    case 'cartographersGuild': {
      const fx = b.cartographersGuild.levels[0].effects;
      return {
        lines: [`New ground pays ${pct(fx.newGroundGoldBonus)} more gold.`, `The land you claim as you walk widens to ${fx.walkingStripM} m each side.`],
        action: null,
      };
    }
    case 'orderOfTheDawn':
      return {
        lines: [`Raise a beacon at a place you visit: the Mist keeps ${fmt.format(b.orderOfTheDawn.levels[0].effects.beaconRadiusM)} m away from it.`],
        action: 'Raise a beacon',
      };
    case 'dawnGate': {
      const n = b.dawnGate.levels[0].effects.angelsPerWeek;
      return {
        lines: [`${n === 1 ? 'An Angel descends' : `${n} Angels descend`} every week to guard your realm.`],
        action: 'See the Angels',
      };
    }
    case 'grailWonder':
      return {
        lines: ['3,000 gold a day, 25% more from every walk, and a frontier the Mist can never take.', 'Your legend is complete.'],
        action: null,
      };
  }
}
