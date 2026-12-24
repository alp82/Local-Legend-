// The kingdom screen: the painted town (components/kingdom-scene.tsx) under the shared top
// bar. Each building spot shows a glowing + to build, the building with its level, or a lock.
// Tapping one opens its screen (components/combat-building-screen.tsx): what it does, Lv N → Lv N+1,
// the cost, Build or Upgrade, and what it trains, casts or sends. Two chips under the top
// bar give the day's construction and the Mist's forecast, which opens the weekly Mist surge.
// A building's first level is followed by a card on what it lets the player do now
// (components/building-unlock-card.tsx), and an upgrade that changes how it looks by the old
// painting turning into the new (components/new-look-card.tsx). During the first steps (docs/tutorial.md), the scene
// points at the building to build.

import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, type ImageSourcePropType, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BuildingUnlockCard } from '@/components/building-unlock-card';
import { type CombatRow, CombatBuildingScreen, type CombatStat, SCREEN_ICONS } from '@/components/combat-building-screen';
import { CardScene } from '@/components/card-scene';
import { type Dialog, DialogCard } from '@/components/dialog-card';
import { GameHud, RESOURCES } from '@/components/game-hud';
import { BUILDING_ART, KingdomScene } from '@/components/kingdom-scene';
import { lairStyles, NamePlate, PLATE, PopupCard, PopupCardView, popupWidth, RuledLine, SectionTitle, StatusBox, Versus } from '@/components/lair-ui';
import { LevelUpCard } from '@/components/level-up-card';
import { LOOT } from '@/components/loot-art';
import { type NewLook, NewLookCard } from '@/components/new-look-card';
import { RADIUS, UI } from '@/components/theme';
import { reportLine, ScoutReportPopup, ScoutReportView, ScoutSend } from '@/components/scouts';
import { TierUpCard } from '@/components/tier-up-card';
import { Button, Chip, ErrorNote } from '@/components/ui';
import { unitArt } from '@/components/unit-art';
import { PLAIN_GLYPH } from '@/components/unit-card';
import { UnitScreen } from '@/components/unit-screen';
import { useKingdom } from '@/hooks/use-kingdom';
import { useLevelUps } from '@/hooks/use-level-ups';
import { askMap, type MapAsk } from '@/hooks/use-map-ask';
import { useNews } from '@/hooks/use-news';
import { useReportTutorial, useTutorialStep } from '@/hooks/use-tutorial';
import { usePowers } from '@/hooks/use-powers';
import { useSettled } from '@/hooks/use-settled';
import { useTierUps } from '@/hooks/use-tier-ups';
import { unitCount } from '@/lib/army';
import { buildingUnlock } from '@/lib/buildingUnlocks';
import { errorText } from '@/lib/errors';
import { celebrate, playMusic, tap } from '@/lib/feedback';
import { timeOf } from '@/lib/format';
import { artTier, constructionsReady, formatResources, nextLevel, nextLook, type Blocker, weeklyRecruits } from '@/lib/kingdom';
import {
  buildBuilding,
  recruitUnits,
  setRest,
  type BuildResult,
  type KingdomState,
  type RecruitableUnit,
} from '@/lib/kingdomApi';
import { BUILDING_BLURBS, isPlot, SCENE, SPOTS, spotState, type SpotState } from '@/lib/kingdomScene';
import { castDialog, raiseBeaconDialog, removeBeaconDialog, spellDialog, tomorrowDialog, tradeDialog, tradedDialog } from '@/lib/powerDialogs';
import { SPELL_ORDER, spellRow, tradeGet, TRADES, tradeRow, tradeTerms } from '@/lib/powers';
import { castSpell, type Powers, removeBeacon, trade, type TradeKind } from '@/lib/powersApi';
import { type BuildingId, type ResourceId, type Resources, rules, type SpellId, type UnitId } from '@/lib/rules.generated';
import { openTier, type Tier, TIER2_NAMES, tier2Gain, troopId, troopName, troopStats } from '@/lib/troops';
import { garrisonOf, isRecruitable, recruitOutcome, unitPlural, unitStatus } from '@/lib/units';
import { DIRECTION_NAMES, scoutFailure } from '@/lib/scouts';
import { type Direction, type ScoutMission, type Scouts, sendScout } from '@/lib/scoutsApi';
import { isThisWeeksResult, surgeSummary, type Surge } from '@/lib/surge';

/**
 * The sky above the painting, shown where the scene is pushed down to clear the top bar: painted
 * on from the scene's top edge (scripts/generate-kingdom-sky.mjs), SKY_HEIGHT scene pixels tall,
 * over the color of its top in case the screen is taller still.
 */
const SKY = '#5c8cd6';
const SKY_IMAGE = require('@/assets/kingdom/sky.jpg');
const SKY_HEIGHT = 520;
/** Scene pixels of sky above the Keep's flag: the top bar may cover this much. */
const SKY_ABOVE_KEEP = 160;

function blockerText(b: Blocker) {
  switch (b.reason) {
    case 'ruler_level':
      return `Needs Ruler level ${b.required}`;
    case 'keep_level':
      return `Needs Keep level ${b.required}`;
    case 'daily_limit':
      return `You’ve used today’s builds. Next one ${timeOf(b.nextBuildAt)}.`;
    case 'not_enough':
      return `Missing ${formatResources(b.missing)}`;
  }
}

function buildOutcome(r: BuildResult) {
  const name = rules.buildings[r.building].name;
  if (r.ok) return `${name} level ${r.level} built. +${r.xp} XP${r.levelUp ? ` · Ruler level ${r.rulerLevel}!` : ''}`;
  switch (r.reason) {
    case 'already_built':
    case 'not_next_level':
      return `${name} is already level ${r.level}.`;
    case 'max_level':
      return `${name} is at its top level.`;
    case 'ruler_level':
      return `${name} level ${r.level} needs Ruler level ${r.required}.`;
    case 'keep_level':
      return `${name} level ${r.level} needs Keep level ${r.required}.`;
    case 'daily_limit':
      return `You’ve used today’s builds. Next one ${timeOf(r.nextBuildAt)}.`;
    case 'not_enough':
      return `Missing ${formatResources(r.missing)}.`;
  }
}

/** The Mist pill's short forecast, and whether it's a warning. */
function mistForecast(surge: Surge): { text: string; warn: boolean } {
  const next = surge.next;
  if (next.notYet) return { text: 'Mist: first surge next week', warn: false };
  if (surge.rest.on || next.rested) return { text: 'Mist: resting', warn: false };
  return next.held ? { text: 'Mist: you’re safe', warn: false } : { text: 'Mist: at risk', warn: true };
}

/**
 * The weekly Mist surge: last Sunday's result on the days after it, this Sunday's forecast, and
 * Rest. `over`: as a plain view, over the Walls' screen.
 */
function SurgeCard({
  surge,
  gameDay,
  busy,
  over,
  onRest,
  onClose,
}: {
  surge: Surge;
  gameDay: string;
  busy: boolean;
  over?: boolean;
  onRest: (on: boolean) => void;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  // A not_yet result only says the first surge is still to come, which the forecast already says.
  const last = isThisWeeksResult(surge.last, gameDay) && surge.last?.outcome !== 'not_yet' ? surge.last : null;
  const summary = last ? surgeSummary(last) : null;
  const next = surge.next;
  const rest = surge.rest;
  const Frame = over ? PopupCardView : PopupCard;
  return (
    <Frame onClose={onClose}>
      <CardScene scene="mist" kicker={`Season ${next.season}, week ${next.seasonWeek}`} width={popupWidth(width)} />
      <NamePlate text="The Mist" color={PLATE.magic} />
      <RuledLine>{`Next surge ${timeOf(next.dueAt)}`}</RuledLine>
      {summary && (
        <>
          <SectionTitle text="LAST SUNDAY" />
          <View accessibilityLiveRegion="polite">
            <Text style={styles.surgeTitle}>{summary.title}</Text>
            {summary.lines.map((line) => (
              <Text key={line} style={styles.surgeLine}>
                {line}
              </Text>
            ))}
          </View>
        </>
      )}
      <SectionTitle text="THIS SUNDAY" />
      {next.notYet ? (
        <StatusBox text="No surge this week. Your first one is next Sunday, at half strength." />
      ) : rest.on || next.rested ? (
        <StatusBox good text="You’re resting, so the surge will skip you." />
      ) : (
        <Versus
          attack={fmt.format(Math.round(next.strength))}
          defense={fmt.format(Math.round(next.defense))}
          attackColor={UI.cream}
          attackLabel="The Mist"
          defenseLabel="Your Defense"
          tone={next.held ? 'good' : 'bad'}>
          <Text style={[lairStyles.outcome, { color: next.held ? UI.good : UI.bad }]}>
            {next.held ? '✓ You’d hold it off.' : 'The Mist would break through.'}
          </Text>
        </Versus>
      )}
      <Button
        label={rest.on ? 'Stop resting' : 'Rest'}
        kind="secondary"
        disabled={busy || (!rest.on && rest.left < 1)}
        onPress={() => onRest(!rest.on)}
        style={styles.rest}
      />
      <Text style={lairStyles.tip}>{`Going away? Surges skip you while you rest. ${rest.left} of ${rest.perSeason} rest days left this season.`}</Text>
    </Frame>
  );
}

/** The units a building trains, in the order they unlock. */
function unitsTrainedAt(building: BuildingId): UnitId[] {
  return (Object.keys(rules.units) as UnitId[])
    .filter((id) => rules.units[id].building === building)
    .sort((a, b) => rules.units[a].buildingLevel - rules.units[b].buildingLevel);
}

/**
 * Every building opens the painted building screen (UI Assets/Template - building screen.png),
 * with this icon by its stats, so every plot opens the same way.
 */
const COMBAT: Record<BuildingId, ImageSourcePropType> = {
  keep: SCREEN_ICONS.castle,
  treasury: require('@/assets/ui/icon-coins.png'),
  barracks: SCREEN_ICONS.swords,
  archeryRange: SCREEN_ICONS.swords,
  stable: SCREEN_ICONS.swords,
  mageGuild: SCREEN_ICONS.swords,
  walls: SCREEN_ICONS.shield,
  watchtower: SCREEN_ICONS.castle,
  tavern: require('@/assets/ui/icon-coins.png'),
  tradingPost: require('@/assets/ui/icon-coins.png'),
  cartographersGuild: require('@/assets/ui/icon-compass.png'),
  orderOfTheDawn: SCREEN_ICONS.shield,
  dawnGate: SCREEN_ICONS.swords,
  grailWonder: require('@/assets/ui/icon-coins.png'),
};

/** What a building will do that the game doesn't run yet. Everything else it does works now. */
const COMING_NEXT: Partial<Record<BuildingId, string>> = {
  stable: 'Coming later: bike rides that claim more land.',
};

const COMPASS_ICON = require('@/assets/ui/icon-compass.png');
const STEPS_ICON = require('@/assets/ui/icon-steps.png');
const MAP_ICON = require('@/assets/ui/tab-map.png');
const HAMMER_ICON = require('@/assets/ui/icon-hammer.png');
const MIST_ICON = require('@/assets/ui/icon-mist.png');

/** A pill with the picture of the resource it's about. */
function resourcePill(amounts: Partial<Resources>, text: string): CombatRow['pills'][number] {
  const id = Object.keys(amounts).find((k) => (amounts[k as ResourceId] ?? 0) > 0);
  return { icon: (RESOURCES.find((r) => r.key === id) ?? RESOURCES[0]).icon, text };
}

/** What the rows of the Keep, the Trading Post, the Mage Guild and the Order of the Dawn do when tapped. */
type PowerActions = {
  castle: () => void;
  trade: (kind: TradeKind) => void;
  spell: (spell: SpellId) => void;
  beacon: (id: number | null) => void;
};

/** Moving the castle, the Trading Post's trades, the Mage Guild's spells, or the Order of the Dawn's beacons. */
function powerRows(building: BuildingId, level: number, powers: Powers | null, balances: Resources, act: PowerActions): CombatRow[] {
  if (building === 'keep') {
    return [
      {
        key: 'castle',
        title: 'Move your castle',
        icon: MAP_ICON,
        pills: [{ icon: SCREEN_ICONS.castle, text: 'Once a day' }],
        note: 'Detours and lairs appear around it.',
        onPress: act.castle,
      },
    ];
  }
  if (!powers || level < 1) return [];
  if (building === 'tradingPost') {
    return TRADES.map(({ kind }) => {
      const row = tradeRow(kind, powers, balances);
      const terms = tradeTerms(kind, level);
      return {
        key: kind,
        title: row.title,
        icon: LOOT[tradeGet(kind)].icon,
        pills: [resourcePill(terms.give, `Give ${row.give}`), resourcePill(terms.get, `Get ${row.get}`)],
        note: row.note,
        ready: row.ready,
        onPress: () => act.trade(kind),
      };
    });
  }
  if (building === 'mageGuild') {
    return SPELL_ORDER.map((spell) => {
      const row = spellRow(spell, powers, balances);
      return {
        key: `spell-${spell}`,
        title: row.title,
        glyph: row.glyph,
        pills: [resourcePill(rules.spells[spell].cost, row.cost)],
        note: row.note,
        ready: row.ready,
        onPress: () => act.spell(spell),
      };
    });
  }
  if (building === 'orderOfTheDawn') {
    const placed: CombatRow[] = powers.beacons.map((b, i) => ({
      key: `beacon-${b.id}`,
      title: `Beacon ${i + 1}`,
      glyph: '🔥',
      pills: [{ icon: SCREEN_ICONS.shield, text: `${powers.beaconRadiusM} m around it` }],
      note: b.visitedThisWeek
        ? 'Safe from this week’s surge'
        : 'Walk near it this week to keep its land safe',
      ready: b.visitedThisWeek,
      onPress: () => act.beacon(b.id),
    }));
    const empty: CombatRow[] = Array.from({ length: Math.max(0, powers.beaconSlots - powers.beacons.length) }, (_, i) => ({
      key: `slot-${i}`,
      title: 'Place a beacon',
      glyph: '🕯️',
      pills: [],
      note: 'Pick a place you walked near this week',
      onPress: () => act.beacon(null),
    }));
    return [...placed, ...empty];
  }
  return [];
}

const WALLS_GATE = require('@/assets/kingdom/walls-gate.png');

/** The tag on a building's painting: that the level shown looks new, or which level will. */
function lookNote(building: BuildingId, level: number, maxLevel: number): string | null {
  if (!BUILDING_ART[building] || level < 1) return null;
  const at = nextLook(level, maxLevel);
  if (at === null) return null;
  return at === level + 1 ? 'New look' : `New look at level ${at}`;
}

/** How a building looked before and looks now, when `level` changed its painting. */
function newLook(building: BuildingId, level: number): NewLook | null {
  const { name, maxLevel } = rules.buildings[building];
  const art = BUILDING_ART[building];
  if (!art || level < 2) return null;
  const [before, after] = [artTier(level - 1, maxLevel), artTier(level, maxLevel)];
  if (before === after) return null;
  return {
    name,
    level,
    before: art[before],
    after: art[after],
    note: building === 'keep' ? 'Your castle looks like this on the map now, and on your friends’ maps.' : undefined,
  };
}

/** A unit's name in the plural, as it goes by now: Pikemen, or Shieldwardens once Tier II is open. */
function unitsNow(unit: UnitId, buildings: Partial<Record<string, number>>, rulerLevel: number): string {
  return openTier(unit, buildings, rulerLevel) === 2 ? TIER2_NAMES[unit].many : unitPlural(unit);
}

/** What a combat building does at `level` and at `nextLvl`. A building not built yet previews level 1. */
function combatStats(building: BuildingId, level: number, nextLvl: number | null, rulerLevel: number): CombatStat[] {
  const preview = nextLvl ?? (level === 0 ? 1 : null);
  // The Stable and the Mage Guild also do something besides training units.
  const extra: CombatStat[] = [];
  if (building === 'stable') {
    const strip = (l: number) => `${rules.buildings.stable.levels[l - 1].effects.bikeStripM} m`;
    extra.push({ label: 'Land from bike rides', now: level > 0 ? strip(level) : '—', next: preview ? strip(preview) : null });
  }
  if (building === 'mageGuild') {
    const spells = (l: number) => String(Object.values(rules.spells).filter((sp) => sp.mageGuildLevel <= l).length);
    extra.push({ label: 'Spells known', now: spells(level), next: preview ? spells(preview) : null });
  }
  const units = unitsTrainedAt(building);
  if (units.length > 0) {
    const trained = units
      .filter((u) => rules.units[u].buildingLevel <= Math.max(level, nextLvl ?? 1))
      .map((u) => ({
        label: `${unitsNow(u, { [building]: level }, rulerLevel)} a week`,
        now: String(weeklyRecruits(u, level)),
        next: nextLvl ? String(weeklyRecruits(u, nextLvl)) : null,
      }));
    // The level that opens a unit's Tier II says so: every unit of it the player has is promoted for
    // free (it also needs the Ruler level).
    const tiers = units
      .filter((u) => nextLvl !== null && level < rules.units[u].tier2.buildingLevel && nextLvl >= rules.units[u].tier2.buildingLevel)
      .map((u) => {
        const needed = rules.units[u].tier2.rulerLevel;
        return { label: rulerLevel >= needed ? 'Tier II opens' : `Tier II at Ruler ${needed}`, now: '', next: TIER2_NAMES[u].many };
      });
    return [...trained, ...tiers, ...extra];
  }
  if (building === 'walls') {
    const def = (l: number) => (l > 0 ? fmt.format(rules.buildings.walls.levels[l - 1].effects.defense) : '0');
    return [{ label: 'Defense', now: def(level), next: nextLvl ? def(nextLvl) : null }];
  }
  const pct = (v: number) => `+${Math.round(v * 100)}%`;
  if (building === 'keep') {
    const fx = (l: number) => rules.buildings.keep.levels[l - 1].effects;
    return [
      { label: 'Gold a day', now: level > 0 ? fmt.format(fx(level).goldTaxPerDay) : '—', next: preview ? fmt.format(fx(preview).goldTaxPerDay) : null },
      { label: 'Mines you can hold', now: level > 0 ? String(fx(level).mineSlots) : '—', next: preview ? String(fx(preview).mineSlots) : null },
    ];
  }
  if (building === 'treasury') {
    const fx = (l: number) => rules.buildings.treasury.levels[l - 1].effects;
    const other = (l: number) => {
      const { woodCap, stoneCap } = fx(l);
      return woodCap === stoneCap ? fmt.format(woodCap) : `${fmt.format(woodCap)} / ${fmt.format(stoneCap)}`;
    };
    return [
      { label: 'Holds gold', now: level > 0 ? fmt.format(fx(level).goldCap) : '—', next: preview ? fmt.format(fx(preview).goldCap) : null },
      { label: 'Holds wood and stone', now: level > 0 ? other(level) : '—', next: preview ? other(preview) : null },
    ];
  }
  if (building === 'tavern') {
    const fx = (l: number) => rules.buildings.tavern.levels[l - 1].effects;
    return [
      { label: 'Detours with gems', now: level > 0 ? `${Math.round(fx(level).gemOfferShare * 100)}%` : '—', next: preview ? `${Math.round(fx(preview).gemOfferShare * 100)}%` : null },
    ];
  }
  if (building === 'tradingPost') {
    const fx = (l: number) => rules.buildings.tradingPost.levels[l - 1].effects;
    return [
      { label: 'Better prices', now: level > 0 ? pct(fx(level).rateImprovement) : '—', next: preview ? pct(fx(preview).rateImprovement) : null },
      { label: 'Trade tickets a week', now: level > 0 ? String(fx(level).freeTicketsPerWeek) : '—', next: preview ? String(fx(preview).freeTicketsPerWeek) : null },
    ];
  }
  if (building === 'cartographersGuild') {
    const fx = (l: number) => rules.buildings.cartographersGuild.levels[l - 1].effects;
    return [
      { label: 'Land on each side', now: level > 0 ? `${fx(level).walkingStripM} m` : '—', next: preview ? `${fx(preview).walkingStripM} m` : null },
      { label: 'Gold on new land', now: level > 0 ? pct(fx(level).newGroundGoldBonus) : '—', next: preview ? pct(fx(preview).newGroundGoldBonus) : null },
    ];
  }
  if (building === 'orderOfTheDawn') {
    const fx = (l: number) => rules.buildings.orderOfTheDawn.levels[l - 1].effects;
    return [
      { label: 'Beacons', now: level > 0 ? String(fx(level).beacons) : '—', next: preview ? String(fx(preview).beacons) : null },
      { label: 'Safe land around each', now: level > 0 ? `${fx(level).beaconRadiusM} m` : '—', next: preview ? `${fx(preview).beaconRadiusM} m` : null },
    ];
  }
  if (building === 'grailWonder') {
    const built = level > 0;
    return [
      { label: 'Gold a day', now: built ? '+3,000' : '—', next: preview ? '+3,000' : null },
      { label: 'Earned from walks', now: built ? '+25%' : '—', next: preview ? '+25%' : null },
      { label: 'Land lost to surges', now: built ? 'None' : '—', next: preview ? 'None' : null },
    ];
  }
  if (building === 'watchtower') {
    const fx = (l: number) => rules.buildings.watchtower.levels[l - 1].effects;
    return [
      { label: 'Detours a day', now: level > 0 ? String(fx(level).offersPerDay) : '—', next: preview ? String(fx(preview).offersPerDay) : null },
      { label: 'Defense', now: level > 0 ? pct(fx(level).defenseBonus) : '—', next: preview ? pct(fx(preview).defenseBonus) : null },
    ];
  }
  return [];
}

/** The Watchtower's rows: send a scout, the scouts out, and the latest reports. */
function scoutRows(scouts: Scouts, onSend: () => void, onReport: (m: ScoutMission) => void): CombatRow[] {
  const home = scouts.total - scouts.out;
  const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return [
    {
      key: 'send',
      title: 'Send a scout',
      icon: COMPASS_ICON,
      pills: [
        { icon: SCREEN_ICONS.castle, text: `${home} of ${scouts.total} home` },
        resourcePill({ gold: scouts.costGold }, `${fmt.format(scouts.costGold)} gold`),
      ],
      note: `Back in ${scouts.tripMinutes} min`,
      ready: home > 0,
      onPress: onSend,
    },
    ...scouts.missions.map((m) => ({
      key: `out-${m.id}`,
      title: `Scout going ${DIRECTION_NAMES[m.direction]}`,
      icon: STEPS_ICON,
      pills: [],
      note: `Back at ${time(m.returnAt)}`,
      onPress: () => {},
    })),
    ...scouts.reports.map((m) => ({
      key: `report-${m.id}`,
      title: `Report from the ${DIRECTION_NAMES[m.direction]}`,
      icon: m.result?.lost ? MIST_ICON : MAP_ICON,
      pills: [],
      note: reportLine(m),
      onPress: () => onReport(m),
    })),
  ];
}

/** The rows under Upgrade: the units a building trains, at the tier they recruit at, each opening its own screen. */
function unitRows(building: BuildingId, kingdom: KingdomState['kingdom'], rulerLevel: number, onOpen: (unit: UnitId) => void): CombatRow[] {
  return unitsTrainedAt(building).map((id) => {
    const status = unitStatus(id, kingdom);
    const available = isRecruitable(id) ? (kingdom.recruits[id]?.available ?? 0) : 0;
    const tier: Tier = openTier(id, kingdom.buildings, rulerLevel);
    const stats = troopStats(troopId(id, tier));
    const gain = tier === 2 ? tier2Gain(id) : null;
    return {
      key: id,
      title: troopName(troopId(id, tier)),
      thumb: unitArt(id, tier).thumb,
      glyph: PLAIN_GLYPH[id],
      pills: [
        { icon: SCREEN_ICONS.swords, text: `Attack ${stats.attack}${gain ? ` ▲${gain.attack}` : ''}` },
        { icon: SCREEN_ICONS.shield, text: `Defense ${stats.defense}${gain ? ` ▲${gain.defense}` : ''}` },
      ],
      note: `${garrisonOf(id, kingdom)} owned · ${
        status.kind === 'ready' ? `recruit up to ${available}` : `needs ${status.building} level ${status.level}`
      }`,
      ready: status.kind === 'ready',
      onPress: () => onOpen(id),
    };
  });
}

const fmt = new Intl.NumberFormat('en-US');

/** The building's screen: its painting, Lv N → Lv N+1, the cost, Build or Upgrade, and its rows. */
function KingdomBuildingCard({
  building,
  state,
  spot,
  busy,
  onClose,
  onBuild,
  onRecruit,
  onScout,
  onRest,
  scoutBack,
  onScoutBackSeen,
  powerRowsFor,
  dialog,
  onDialogClose,
}: {
  building: BuildingId;
  state: KingdomState;
  spot: SpotState;
  busy: boolean;
  onClose: () => void;
  onBuild: (level: number) => void;
  onRecruit: (unit: RecruitableUnit, count: number, tier: Tier) => Promise<string | null>;
  onScout: (direction: Direction) => Promise<string | null>;
  onRest: (on: boolean) => void;
  /** A scout just back, to show on the Watchtower's screen. */
  scoutBack?: ScoutMission | null;
  onScoutBackSeen?: () => void;
  /** The castle's move, or the trades, spells or beacons under Upgrade, at the building's level. */
  powerRowsFor?: (level: number) => CombatRow[];
  /** A trade's, a spell's or a beacon's card, over the screen. */
  dialog: Dialog | null;
  onDialogClose: () => void;
}) {
  const [unit, setUnit] = useState<UnitId | null>(null);
  const [scoutOpen, setScoutOpen] = useState(false);
  const [mistOpen, setMistOpen] = useState(false);
  const [report, setReport] = useState<ScoutMission | null>(null);
  const def = rules.buildings[building];
  const level = isPlot(building) ? (state.kingdom.buildings[building] ?? 0) : 0;
  const next = isPlot(building) ? nextLevel(building, state.kingdom, state.resources, state.rulerLevel, state.ruler?.hero) : null;

  let hint: string | null = null;
  if (spot.kind === 'locked') {
    hint = `Unlocks at Ruler level ${spot.required}. You’re level ${state.rulerLevel}. Walk, open chests and build to level up.`;
  } else if (next?.blocker) hint = blockerText(next.blocker);
  else if (!next) hint = 'Top level reached.';
  const later = COMING_NEXT[building];
  if (later) hint = hint ? `${hint}\n${later}` : later;

  const cost = spot.kind === 'locked' ? undefined : next?.cost;
  const xp = spot.kind === 'locked' ? undefined : next?.constructionXp;
  const action =
    spot.kind === 'locked'
      ? { label: 'Build', onPress: () => {}, disabled: true }
      : !next
        ? undefined
        : { label: level === 0 ? 'Build' : 'Upgrade', onPress: () => onBuild(next.level), disabled: busy || next.blocker !== null };

  let levelFrom: string;
  let levelTo: string;
  if (spot.kind === 'locked') [levelFrom, levelTo] = ['Locked', `Ruler ${spot.required}`];
  else if (!next) [levelFrom, levelTo] = [`Lv ${level}`, 'MAX'];
  else if (level === 0) [levelFrom, levelTo] = ['Empty', 'Lv 1'];
  else [levelFrom, levelTo] = [`Lv ${level}`, `Lv ${next.level}`];
  // Units go by their Tier II name here too, once it's open.
  const blurb = unitsTrainedAt(building).reduce(
    (text, u) => text.replace(unitPlural(u), unitsNow(u, state.kingdom.buildings, state.rulerLevel)),
    BUILDING_BLURBS[building],
  );
  const surge = state.surge.next;
  const rows: CombatRow[] =
    building === 'walls'
      ? [
          {
            key: 'mist',
            title: 'This Sunday’s surge',
            icon: MIST_ICON,
            pills: surge.notYet
              ? [{ icon: SCREEN_ICONS.shield, text: 'First surge next week' }]
              : [
                  { icon: SCREEN_ICONS.swords, text: `Mist ${Math.round(surge.strength)}` },
                  { icon: SCREEN_ICONS.shield, text: `You ${Math.round(surge.defense)}` },
                ],
            note: surge.notYet ? 'Tap to see more' : surge.held ? 'You’d hold it off' : 'The Mist would break through',
            ready: !surge.notYet && surge.held,
            onPress: () => setMistOpen(true),
          },
        ]
      : building === 'watchtower' && state.scouts && level > 0
        ? scoutRows(state.scouts, () => setScoutOpen(true), setReport)
        : [...unitRows(building, state.kingdom, state.rulerLevel, setUnit), ...(powerRowsFor?.(level) ?? [])];
  const rowsTitle =
    building === 'keep'
      ? 'ON THE MAP'
      : building === 'tradingPost' && level > 0
      ? 'TRADES'
      : building === 'orderOfTheDawn' && level > 0
        ? 'BEACONS'
        : building === 'mageGuild' && level > 0
          ? 'UNITS AND SPELLS'
          : unitsTrainedAt(building).length > 0
            ? 'UNITS'
            : building === 'watchtower' && level > 0
              ? 'SCOUTS'
              : undefined;
  return (
    <CombatBuildingScreen
      onClose={onClose}
      title={def.name}
      levelFrom={levelFrom}
      levelTo={levelTo}
      art={building === 'walls' ? WALLS_GATE : BUILDING_ART[building]?.[artTier(Math.max(1, next?.level ?? level), def.maxLevel)]}
      artNote={lookNote(building, level, def.maxLevel)}
      icon={COMBAT[building]}
      stats={combatStats(building, level, next?.level ?? null, state.rulerLevel)}
      cost={cost}
      balances={state.resources}
      xp={xp}
      action={action}
      hint={hint}
      costNote={spot.kind === 'locked' ? 'Locked' : undefined}
      description={blurb}
      rowsTitle={rowsTitle}
      rows={rows}
      overlay={
        unit ? (
          <UnitScreen unit={unit} state={state} busy={busy} onRecruit={onRecruit} onClose={() => setUnit(null)} />
        ) : scoutOpen && state.scouts ? (
          <ScoutSend
            scouts={state.scouts}
            gold={state.resources.gold}
            busy={busy}
            onSend={async (d) => {
              const line = await onScout(d);
              if (!line) setScoutOpen(false);
              return line;
            }}
            onClose={() => setScoutOpen(false)}
          />
        ) : mistOpen ? (
          <SurgeCard over surge={state.surge} gameDay={state.gameDay} busy={busy} onRest={onRest} onClose={() => setMistOpen(false)} />
        ) : report ? (
          <ScoutReportView mission={report} onClose={() => setReport(null)} />
        ) : scoutBack && onScoutBackSeen ? (
          <ScoutReportView mission={scoutBack} onClose={onScoutBackSeen} />
        ) : dialog ? (
          <DialogCard dialog={dialog} onClose={onDialogClose} />
        ) : null
      }
    />
  );
}

/** The Kingdom tab announces only scouts coming back; the map announces the rest. */
const SCOUT_NEWS = ['scout'] as const;

export default function KingdomScreen() {
  const { state, error, busy, run, reload } = useKingdom();
  const news = useNews(true, SCOUT_NEWS);
  const powersState = usePowers();
  const scoutBack = news.item?.kind === 'scout' ? news.item : null;
  // A unit's Tier II just opened (building the level closes its screen first): its card.
  const tierUp = useTierUps(state);
  const focused = useIsFocused();
  useFocusEffect(playMusic);
  // A new Ruler level, congratulated after the other cards.
  const levelUps = useLevelUps(state?.rulerLevel);
  /** Done with a scout's report: next one, and the kingdom again (the scout is home, the find paid). */
  function scoutSeen() {
    news.dismiss();
    reload();
  }
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<BuildingId | 'mist' | null>(null);
  /** A building whose first level was just built: its card says what it opens. */
  const [unlocked, setUnlocked] = useState<BuildingId | null>(null);
  /** An upgrade that changed how a building looks. */
  const [grown, setGrown] = useState<NewLook | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [topHeight, setTopHeight] = useState(0);

  // The first steps: what this screen shows done, and the building to point at.
  const step = useTutorialStep();
  const soldiers = state ? unitCount(state.kingdom.garrison) + unitCount(state.army?.away ?? {}) : 0;
  useReportTutorial(
    state ? { buildings: state.kingdom.buildings, soldiers } : null,
    state ? `${state.kingdom.buildings.barracks}-${state.kingdom.buildings.walls}-${soldiers}` : '',
  );
  const pointAt: BuildingId | null = step?.id === 'barracks' ? 'barracks' : step?.id === 'walls' ? 'walls' : null;
  const { width } = useWindowDimensions();
  // Push the scene down just enough that the top bar and pills cover only sky, never the Keep.
  const sceneOffset = Math.max(0, topHeight - SKY_ABOVE_KEEP * (width / SCENE.width));

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const showLevelUp = useSettled(focused && !scoutBack && open === null && !unlocked && !grown && !tierUp.unit && !!levelUps.up, 700);

  async function rest(on: boolean) {
    setNotice(null);
    try {
      const r = await setRest(on);
      if (!r.ok) setNotice('You have no rest days left this season.');
      reload();
    } catch (e) {
      setNotice(errorText(e));
    }
  }

  async function build(building: BuildingId, level: number) {
    if (!isPlot(building)) return;
    setNotice(null);
    tap();
    const r = await run(() => buildBuilding(building, level));
    if (!r) return;
    if (r.ok) celebrate('build');
    setNotice(buildOutcome(r));
    // Close on success so the new building appears in the scene.
    if (r.ok) setOpen(null);
    // A first level says what it opens, once the building has been seen standing in the town.
    if (r.ok && level === 1 && buildingUnlock(building)) setTimeout(() => setUnlocked(building), 450);
    // An upgrade that changes its painting shows the old one turning into the new.
    const look = r.ok ? newLook(building, level) : null;
    if (look) setTimeout(() => setGrown(look), 450);
  }

  async function recruit(unit: RecruitableUnit, count: number, tier: Tier): Promise<string | null> {
    const r = await run(() => recruitUnits(unit, count, tier));
    return r ? recruitOutcome(r) : null;
  }

  /** Sends a scout, then reloads the kingdom (gold, and the scout out). A line on failure, null once sent. */
  async function scout(direction: Direction): Promise<string | null> {
    try {
      const r = await sendScout(direction);
      reload();
      // It knows when they're due back, to show the report then.
      if (r.ok) news.reload();
      return scoutFailure(r);
    } catch (e) {
      return errorText(e);
    }
  }

  /** Goes to the map to aim a spell, a beacon or the castle there, or to pick a detour. */
  function toMap(ask: MapAsk): null {
    setOpen(null);
    askMap(ask);
    router.navigate('/');
    return null;
  }

  // A trade, a spell or a beacon asks on a card, which turns into what came of it. The castle asks
  // on the map, once it has a spot.
  const powerActions: PowerActions = {
    castle: () => toMap('castle'),
    trade(kind) {
      const p = powersState.powers;
      if (!p || !state) return;
      setDialog({
        ...tradeDialog(kind, p, state.resources),
        confirm: {
          label: 'Trade',
          disabled: !tradeRow(kind, p, state.resources).ready,
          run: async () => {
            const r = await trade(kind);
            powersState.set(r.powers);
            reload();
            if (r.ok) celebrate('chest', 'common');
            return tradedDialog(r);
          },
        },
      });
    },
    spell(spell) {
      const p = powersState.powers;
      if (!p || !state) return;
      if (spell === 'farSight' && p.farSightCastToday) {
        setDialog(tomorrowDialog(p));
        return;
      }
      const card = spellDialog(spell, p, state.resources);
      if (card.note) setDialog(card);
      else if (spell === 'scry' || spell === 'ward') {
        setDialog({ ...card, confirm: { label: 'Choose on the map', run: () => toMap(spell) } });
      } else if (spell === 'lure') {
        setDialog({ ...card, confirm: { label: 'Choose a detour', run: () => toMap('detours') } });
      } else {
        setDialog({
          ...card,
          confirm: {
            label: `Cast ${rules.spells[spell].name}`,
            run: async () => {
              const r = await castSpell(spell);
              powersState.set(r.powers);
              reload();
              if (r.ok) celebrate('deed');
              return castDialog(r);
            },
          },
        });
      }
    },
    beacon(id) {
      if (id === null) {
        setDialog({ ...raiseBeaconDialog(), confirm: { label: 'Choose on the map', run: () => toMap('beacon') } });
        return;
      }
      setDialog({
        ...removeBeaconDialog(),
        confirm: {
          label: 'Remove',
          danger: true,
          run: async () => {
            const r = await removeBeacon(id);
            powersState.set(r.powers);
            return null;
          },
        },
      });
    },
  };

  if (!state) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <GameHud economy={null} />
        <View style={styles.center}>
          {error ? <ErrorNote>{error}</ErrorNote> : <ActivityIndicator color={UI.cream} />}
        </View>
      </SafeAreaView>
    );
  }

  const k = state.kingdom;
  const states = Object.fromEntries(
    SPOTS.map((s) => [s.building, spotState(s.building, k, state.resources, state.rulerLevel, state.ruler?.hero)]),
  ) as Partial<Record<BuildingId, SpotState>>;
  const mist = mistForecast(state.surge);
  const ready = constructionsReady(k);
  const openSpot = open && open !== 'mist' ? states[open] : undefined;

  return (
    <View style={[styles.screen, styles.sky]}>
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: sceneOffset }}>
        <Image
          source={SKY_IMAGE}
          style={{ position: 'absolute', left: 0, top: sceneOffset - SKY_HEIGHT * (width / SCENE.width), width, height: SKY_HEIGHT * (width / SCENE.width) }}
          accessibilityIgnoresInvertColors
        />
        <KingdomScene states={states} onSpotPress={setOpen} pointAt={open === null ? pointAt : null} />
      </ScrollView>

      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={styles.top}
        pointerEvents="box-none"
        onLayout={(e) => setTopHeight(e.nativeEvent.layout.height)}>
        <GameHud economy={state} />
        <View style={styles.pills} pointerEvents="box-none">
          <Chip icon={HAMMER_ICON} text={ready ?? `Next build ${timeOf(k.nextBuildAt)}`} />
          <Chip
            icon={MIST_ICON}
            text={`${mist.text} ›`}
            tone={mist.warn ? 'bad' : 'magic'}
            onPress={() => setOpen('mist')}
            accessibilityLabel={mist.text}
            accessibilityHint="Shows this week’s surge"
          />
        </View>
      </SafeAreaView>

      {(notice || error) && (
        <View style={styles.toastWrap} pointerEvents="none">
          {notice ? (
            <Text style={styles.toast} accessibilityLiveRegion="polite">
              {notice}
            </Text>
          ) : (
            <ErrorNote>{error}</ErrorNote>
          )}
        </View>
      )}

      {open === 'mist' && <SurgeCard surge={state.surge} gameDay={state.gameDay} busy={busy} onRest={rest} onClose={() => setOpen(null)} />}
      {open && open !== 'mist' && openSpot && (
        <KingdomBuildingCard
          key={open}
          building={open}
          state={state}
          spot={openSpot}
          busy={busy}
          onClose={() => setOpen(null)}
          onBuild={(level) => build(open, level)}
          onRecruit={recruit}
          onScout={scout}
          onRest={rest}
          scoutBack={open === 'watchtower' ? scoutBack : null}
          onScoutBackSeen={scoutSeen}
          powerRowsFor={(level) => powerRows(open, level, powersState.powers, state.resources, powerActions)}
          dialog={dialog}
          onDialogClose={() => setDialog(null)}
        />
      )}
      {/* A scout back while no building is open; on the Watchtower's screen it shows there instead. */}
      {scoutBack && open === null && <ScoutReportPopup mission={scoutBack} onClose={scoutSeen} />}
      {unlocked && open === null && !scoutBack && (
        <BuildingUnlockCard
          building={unlocked}
          art={unlocked === 'walls' ? WALLS_GATE : BUILDING_ART[unlocked]?.[1]}
          onClose={() => setUnlocked(null)}
          onAction={() => {
            setUnlocked(null);
            // One card at a time: the building's own screen opens once this one has gone.
            setTimeout(() => setOpen(unlocked === 'walls' ? 'mist' : unlocked), 350);
          }}
        />
      )}
      {grown && open === null && !scoutBack && <NewLookCard look={grown} onClose={() => setGrown(null)} />}
      {/* One card at a time: a new building's or a new look's card first, then a unit's new tier, then a new Ruler level. */}
      {focused && !scoutBack && open === null && !unlocked && !grown && tierUp.unit && (
        <TierUpCard key={tierUp.unit} unit={tierUp.unit} kingdom={state.kingdom} onClose={tierUp.dismiss} />
      )}
      {showLevelUp && levelUps.up && <LevelUpCard {...levelUps.up} ruler={state.ruler ?? null} onClose={levelUps.dismiss} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.night },
  sky: { backgroundColor: SKY },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 12, paddingTop: 8 },
  toastWrap: { position: 'absolute', left: 12, right: 12, bottom: 12 },
  toast: {
    color: UI.text,
    backgroundColor: UI.panel,
    borderColor: UI.goldLine,
    borderWidth: 1.5,
    borderRadius: RADIUS.box,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    lineHeight: 19,
    overflow: 'hidden',
  },
  surgeTitle: { color: UI.cream, fontSize: 16, fontWeight: '700', textAlign: 'center', marginTop: 8, paddingHorizontal: 18 },
  surgeLine: { color: UI.text, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 2, paddingHorizontal: 18 },
  rest: { marginTop: 16, marginHorizontal: 16 },
});
