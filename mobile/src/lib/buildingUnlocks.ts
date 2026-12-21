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
          `Hold up to ${fmt.format(fx.goldCap)} gold, ${fmt.format(fx.woodCap)} wood and ${fmt.format(fx.stoneCap)} stone.`,
          'Upgrade it to hold more.',
        ],
        action: null,
      };
    }
    case 'walls':
      return {
        lines: [
          `Get ${fmt.format(b.walls.levels[0].effects.defense)} Defense in every Sunday surge.`,
        ],
        action: 'See this week’s surge',
      };
    case 'barracks':
      return {
        lines: ['Recruit Pikemen to defend your land and raid lairs.', 'Get new recruits every week.'],
        action: 'Recruit Pikemen',
      };
    case 'archeryRange':
      return {
        lines: ['Recruit Archers to raid lairs. They always come home, unless the lair is a trap.'],
        action: 'Recruit Archers',
      };
    case 'watchtower': {
      const fx = b.watchtower.levels[0].effects;
      return {
        lines: [
          'Send scouts into the Mist to find lairs, mines and gold.',
          `See ${fmt.format(fx.mistSightM)} m into the Mist, and get ${fx.offersPerDay} detours a day.`,
          `Defend ${pct(fx.defenseBonus)} better in surges.`,
        ],
        action: 'Send a scout',
      };
    }
    case 'tavern':
      return {
        lines: [`Find gems on ${pct(b.tavern.levels[0].effects.gemOfferShare)} of your detours.`],
        action: null,
      };
    case 'stable':
      return {
        lines: [`Recruit Knights once the Stable is level ${rules.units.knight.buildingLevel}.`],
        action: 'See the Stable',
      };
    case 'mageGuild': {
      const spells = Object.values(rules.spells).filter((s) => s.mageGuildLevel <= 1);
      return {
        lines: [
          `Cast ${spells.map((s) => s.name).join(' and ')}, and learn a new spell with each level.`,
          `Recruit Battlemages once the Mage Guild is level ${rules.units.battlemage.buildingLevel}.`,
        ],
        action: 'See your spells',
      };
    }
    case 'tradingPost':
      return {
        lines: ['Trade one resource for another.', `Get ${b.tradingPost.levels[0].effects.freeTicketsPerWeek} free trade tickets every week.`],
        action: 'Trade',
      };
    case 'cartographersGuild': {
      const fx = b.cartographersGuild.levels[0].effects;
      return {
        lines: [`Earn ${pct(fx.newGroundGoldBonus)} more gold on new land.`, `Claim ${fx.walkingStripM} m on each side as you walk.`],
        action: null,
      };
    }
    case 'orderOfTheDawn':
      return {
        lines: [`Place a beacon where you walk every week. Land within ${fmt.format(b.orderOfTheDawn.levels[0].effects.beaconRadiusM)} m of it is safe from surges.`],
        action: 'Place a beacon',
      };
    case 'dawnGate': {
      const n = b.dawnGate.levels[0].effects.angelsPerWeek;
      return {
        lines: [`Recruit ${n === 1 ? 'an Angel' : `${n} Angels`} every week.`],
        action: 'See the Angels',
      };
    }
    case 'grailWonder':
      return {
        lines: ['Earn 3,000 gold a day and 25% more from every walk.', 'Keep all your land: the Mist can’t take it any more.'],
        action: null,
      };
  }
}
