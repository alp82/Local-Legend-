// The kingdom screen: the painted town (components/kingdom-scene.tsx) under the shared top
// bar. Each building spot shows a glowing + to build, the building with its level, or a lock.
// Tapping one opens its card (components/building-card.tsx): what it does, Lv. N → Lv. N+1,
// the cost, and Build or Upgrade. The Barracks' card recruits Pikemen. Two pills under the top
// bar give the day's construction and the Mist's forecast, which opens the weekly Mist surge.

import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BuildingCard } from '@/components/building-card';
import { BuildingScreen, type ScreenStat, type ScreenTheme } from '@/components/building-screen';
import { GameHud, RESOURCES } from '@/components/game-hud';
import { BUILDING_ART, KingdomScene } from '@/components/kingdom-scene';
import { UI } from '@/components/theme';
import { useKingdom } from '@/hooks/use-kingdom';
import { affordablePikemen, artTier, formatResources, nextLevel, pikemenCost, shortfall, type Blocker, weeklyPikemen } from '@/lib/kingdom';
import {
  buildBuilding,
  recruitPikemen,
  setRest,
  type BuildResult,
  type KingdomState,
  type RecruitResult,
} from '@/lib/kingdomApi';
import { BUILDING_BLURBS, isPlot, SCENE, SPOTS, spotState, type SpotState } from '@/lib/kingdomScene';
import { type BuildingId, rules, type Resources } from '@/lib/rules.generated';
import { isThisWeeksResult, surgeSummary, type Surge } from '@/lib/surge';

/** The painting's sky, shown above it when the scene is pushed down to clear the top bar. */
const SKY = '#9ebeea';
/** Scene pixels of sky above the Keep's flag: the top bar may cover this much. */
const SKY_ABOVE_KEEP = 160;

function timeOf(iso: string | null) {
  if (!iso) return 'tomorrow';
  const d = new Date(iso);
  return d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

function blockerText(b: Blocker) {
  switch (b.reason) {
    case 'ruler_level':
      return `Needs Ruler level ${b.required}`;
    case 'keep_level':
      return `Needs Keep level ${b.required}`;
    case 'daily_limit':
      return `Next construction ${timeOf(b.nextBuildAt)}`;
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
      return `You've built today. Next construction ${timeOf(r.nextBuildAt)}.`;
    case 'not_enough':
      return `Missing ${formatResources(r.missing)}.`;
  }
}

function recruitOutcome(r: RecruitResult) {
  if (r.ok) return `${r.count} Pikemen recruited. Garrison: ${r.garrison}.`;
  switch (r.reason) {
    case 'needs_building':
      return 'Build a Barracks to recruit Pikemen.';
    case 'not_enough_recruits':
      return `Only ${r.available} recruits are available this week.`;
    case 'not_enough':
      return `Missing ${formatResources(r.missing)}.`;
  }
}

/** Why no Pikeman can be recruited now, or null when at least one can. */
function recruitBlocker(available: number, missing: Partial<Resources> | null, nextRecruitsAt: string | null) {
  if (available < 1) return `No recruits left this week. New recruits arrive ${timeOf(nextRecruitsAt)}.`;
  if (missing) return `Missing ${formatResources(missing)} to recruit a Pikeman.`;
  return null;
}

/** The Mist pill's short forecast, and whether it's a warning. */
function mistForecast(surge: Surge): { text: string; warn: boolean } {
  const next = surge.next;
  if (next.notYet) return { text: 'Mist: first surge next week', warn: false };
  if (surge.rest.on || next.rested) return { text: 'Mist: resting', warn: false };
  return next.held ? { text: 'Mist: holding', warn: false } : { text: 'Mist: at risk', warn: true };
}

function SurgeCard({ surge, gameDay, busy, onRest }: { surge: Surge; gameDay: string; busy: boolean; onRest: (on: boolean) => void }) {
  // A not_yet result only says the first surge is still to come, which the forecast already says.
  const last = isThisWeeksResult(surge.last, gameDay) && surge.last?.outcome !== 'not_yet' ? surge.last : null;
  const summary = last ? surgeSummary(last) : null;
  const next = surge.next;
  const rest = surge.rest;
  let forecast: string;
  if (next.notYet) forecast = 'No surge this Sunday. Your first surge comes the Sunday after, at half strength.';
  else if (rest.on || next.rested) forecast = 'You\'re resting: this Sunday\'s surge will pass you by.';
  else {
    forecast = `This Sunday night: strength ${Math.round(next.strength)} against your defense ${Math.round(next.defense)}`
      + `${next.gentle ? ' (gentle first surge)' : ''}. `
      + (next.held ? 'Your defense would hold.' : 'The Mist would break through.');
  }
  return (
    <View style={styles.section}>
      <Text style={styles.title}>The Mist</Text>
      {summary && (
        <View accessibilityLiveRegion="polite" style={styles.surgeResult}>
          <Text style={styles.statusText}>{summary.title}</Text>
          {summary.lines.map((line) => (
            <Text key={line} style={styles.muted}>
              {line}
            </Text>
          ))}
        </View>
      )}
      <Text style={styles.body}>{forecast}</Text>
      <Text style={styles.muted}>{`Season ${next.season}, week ${next.seasonWeek} · surge due ${timeOf(next.dueAt)}`}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy || (!rest.on && rest.left < 1) }}
        disabled={busy || (!rest.on && rest.left < 1)}
        onPress={() => onRest(!rest.on)}
        style={({ pressed }) => [styles.button, styles.secondaryButton, (busy || (!rest.on && rest.left < 1)) && styles.buttonOff, pressed && styles.pressed]}>
        <Text style={styles.secondaryText}>{rest.on ? 'Stop resting' : 'Rest'}</Text>
      </Pressable>
      <Text style={styles.hint}>{`${rest.left} of ${rest.perSeason} Rest days left this season. While you rest, surges skip you.`}</Text>
    </View>
  );
}

function Recruit({ state, busy, onRecruit }: { state: KingdomState; busy: boolean; onRecruit: (count: number) => void }) {
  const [recruitCount, setRecruitCount] = useState(1);
  const k = state.kingdom;
  const pool = k.recruits.pikeman;
  const canRecruit = affordablePikemen(k, state.resources);
  const count = Math.max(1, Math.min(recruitCount, Math.max(1, canRecruit)));
  const cantRecruit = canRecruit < 1 ? recruitBlocker(pool.available, shortfall(state.resources, pikemenCost(1)), k.nextRecruitsAt) : null;
  return (
    <View style={styles.section}>
      <Text style={styles.subtitle}>{`Garrison: ${k.garrison.pikeman ?? 0} Pikemen`}</Text>
      <Text style={styles.muted}>
        {`${pool.available} recruits available`}
        {pool.lastWeek > 0 ? ` (${pool.lastWeek} leave on Monday)` : ''}
        {` · new recruits ${timeOf(k.nextRecruitsAt)}`}
      </Text>
      <View style={styles.stepper}>
        <Pressable accessibilityRole="button" accessibilityLabel="Fewer" onPress={() => setRecruitCount(Math.max(1, count - 1))} style={styles.stepButton}>
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <Text style={styles.count}>{count}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="More" onPress={() => setRecruitCount(Math.min(Math.max(1, canRecruit), count + 1))} style={styles.stepButton}>
          <Text style={styles.stepText}>+</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setRecruitCount(Math.max(1, canRecruit))} style={styles.stepButton}>
          <Text style={styles.stepText}>Max</Text>
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy || canRecruit < 1 }}
        disabled={busy || canRecruit < 1}
        onPress={() => onRecruit(count)}
        style={({ pressed }) => [styles.button, styles.secondaryButton, (busy || canRecruit < 1) && styles.buttonOff, pressed && styles.pressed]}>
        <Text style={styles.secondaryText}>{`Recruit ${count} for ${formatResources(pikemenCost(count))}`}</Text>
      </Pressable>
      {cantRecruit && <Text style={styles.hint}>{cantRecruit}</Text>}
    </View>
  );
}

/** Buildings shown full screen on a painted background instead of the card (a look being tried). */
const SCREEN_THEMES: Partial<Record<BuildingId, ScreenTheme>> = { treasury: 'terrace', barracks: 'balcony' };

const fmt = new Intl.NumberFormat('en-US');

/** What the building does now and at its next level, for the full-screen view. */
function buildingStats(building: BuildingId, level: number, nextLvl: number | null): ScreenStat[] {
  if (building === 'treasury') {
    const caps = (l: number) => (l > 0 ? rules.buildings.treasury.levels[l - 1].effects : null);
    const now = caps(level);
    const next = nextLvl ? caps(nextLvl) : null;
    return (['gold', 'wood', 'stone'] as const).map((r) => {
      const key = `${r}Cap` as const;
      return {
        icon: RESOURCES.find((x) => x.key === r)?.icon,
        label: `Holds ${r}`,
        now: now ? fmt.format(now[key]) : '—',
        next: next ? fmt.format(next[key]) : null,
      };
    });
  }
  if (building === 'barracks') {
    // The garrison shows in the recruiting section below.
    return [{ label: 'Pikemen a week', now: String(weeklyPikemen(level)), next: nextLvl ? String(weeklyPikemen(nextLvl)) : null }];
  }
  return [];
}

/** The building's card: its painting, Lv. N → Lv. N+1, the cost, and Build or Upgrade. */
function KingdomBuildingCard({
  building,
  state,
  spot,
  busy,
  onClose,
  onBuild,
  onRecruit,
  onMist,
}: {
  building: BuildingId;
  state: KingdomState;
  spot: SpotState;
  busy: boolean;
  onClose: () => void;
  onBuild: (level: number) => void;
  onRecruit: (count: number) => void;
  onMist: () => void;
}) {
  const def = rules.buildings[building];
  const place = SPOTS.find((s) => s.building === building);
  const level = isPlot(building) ? state.kingdom.buildings[building] : 0;
  const next = isPlot(building) ? nextLevel(building, state.kingdom, state.resources, state.rulerLevel) : null;
  // A painted building (Keep, Walls) shows itself in the backdrop; the others stand in front of it.
  const art = place?.painted ? undefined : BUILDING_ART[building]?.[artTier(Math.max(1, next?.level ?? level), def.maxLevel)];

  let levelLine: string;
  if (spot.kind === 'locked') levelLine = spot.reason === 'ruler_level' ? `Locked · Ruler Lv. ${spot.required}` : 'Coming soon';
  else if (!next) levelLine = `Lv. ${level} · Max`;
  else if (level === 0) levelLine = 'Build · Lv. 1';
  else levelLine = `Lv. ${level} → Lv. ${next.level}`;

  let hint: string | null = null;
  if (spot.kind === 'locked') {
    hint = spot.reason === 'ruler_level'
      ? `Unlocks at Ruler level ${spot.required}. You're level ${state.rulerLevel}: walk, take detours and build to level up.`
      : 'This building comes in a later update.';
  } else if (next?.blocker) hint = blockerText(next.blocker);
  else if (!next) hint = 'At its top level.';

  const cost = spot.kind === 'locked' ? undefined : next?.cost;
  const xp = spot.kind === 'locked' ? undefined : next?.constructionXp;
  const action =
    spot.kind === 'locked' || !next
      ? undefined
      : { label: level === 0 ? 'Build' : 'Upgrade', onPress: () => onBuild(next.level), disabled: busy || next.blocker !== null };

  // Trying two full-screen looks: the Treasury on the terrace, the Barracks on the balcony.
  const screenTheme = SCREEN_THEMES[building];
  if (screenTheme) {
    return (
      <BuildingScreen
        theme={screenTheme}
        onClose={onClose}
        title={def.name}
        levelLine={levelLine}
        description={BUILDING_BLURBS[building]}
        art={BUILDING_ART[building]?.[artTier(Math.max(1, level), def.maxLevel)]}
        stats={buildingStats(building, level, next?.level ?? null)}
        cost={cost}
        balances={state.resources}
        xp={xp}
        action={action}
        hint={hint}>
        {building === 'barracks' && level >= rules.units.pikeman.buildingLevel && <Recruit state={state} busy={busy} onRecruit={onRecruit} />}
      </BuildingScreen>
    );
  }

  return (
    <BuildingCard
      visible
      onClose={onClose}
      title={def.name}
      levelLine={levelLine}
      description={BUILDING_BLURBS[building]}
      art={art}
      focus={place}
      painted={place?.painted}
      emblem={art || place?.painted ? undefined : spot.kind === 'locked' ? 'lock' : 'plus'}
      cost={cost}
      balances={state.resources}
      xp={xp}
      action={action}
      hint={hint}>
      {building === 'barracks' && level >= rules.units.pikeman.buildingLevel && <Recruit state={state} busy={busy} onRecruit={onRecruit} />}
      {building === 'walls' && (
        <Pressable accessibilityRole="button" onPress={onMist} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
          <Text style={styles.linkText}>{'See this Sunday’s Mist forecast ›'}</Text>
        </Pressable>
      )}
    </BuildingCard>
  );
}

function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.sheetRoot}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <SafeAreaView edges={['bottom']} style={styles.panel}>
          <View style={styles.grabber} />
          <ScrollView contentContainerStyle={styles.panelScroll}>{children}</ScrollView>
          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
            <Text style={styles.secondaryText}>Close</Text>
          </Pressable>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export default function KingdomScreen() {
  const { state, error, busy, run, reload } = useKingdom();
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<BuildingId | 'mist' | null>(null);
  const [topHeight, setTopHeight] = useState(0);
  const { width } = useWindowDimensions();
  // Push the scene down just enough that the top bar and pills cover only sky, never the Keep.
  const sceneOffset = Math.max(0, topHeight - SKY_ABOVE_KEEP * (width / SCENE.width));

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  async function rest(on: boolean) {
    setNotice(null);
    try {
      const r = await setRest(on);
      if (!r.ok) setNotice('You have no Rest days left this season.');
      reload();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  }

  async function build(building: BuildingId, level: number) {
    if (!isPlot(building)) return;
    setNotice(null);
    const r = await run(() => buildBuilding(building, level));
    if (!r) return;
    setNotice(buildOutcome(r));
    // Close on success so the new building appears in the scene.
    if (r.ok) setOpen(null);
  }

  async function recruit(count: number) {
    setNotice(null);
    const r = await run(() => recruitPikemen(count));
    if (r) setNotice(recruitOutcome(r));
  }

  if (!state) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <GameHud economy={null} />
        <View style={styles.center}>
          {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color="#fff" />}
        </View>
      </SafeAreaView>
    );
  }

  const k = state.kingdom;
  const states = Object.fromEntries(
    SPOTS.map((s) => [s.building, spotState(s.building, k, state.resources, state.rulerLevel)]),
  ) as Partial<Record<BuildingId, SpotState>>;
  const mist = mistForecast(state.surge);
  const canBuildToday = k.buildsToday < k.buildsPerDay;
  const openSpot = open && open !== 'mist' ? states[open] : undefined;

  return (
    <View style={[styles.screen, styles.sky]}>
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: sceneOffset }}>
        <KingdomScene states={states} onSpotPress={setOpen} />
      </ScrollView>

      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={styles.top}
        pointerEvents="box-none"
        onLayout={(e) => setTopHeight(e.nativeEvent.layout.height)}>
        <GameHud economy={state} />
        <View style={styles.pills} pointerEvents="box-none">
          <View style={styles.pill}>
            <Text style={styles.pillText}>{canBuildToday ? 'A construction is ready today' : `Next construction ${timeOf(k.nextBuildAt)}`}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Opens this week's Mist surge"
            onPress={() => setOpen('mist')}
            style={({ pressed }) => [styles.pill, mist.warn && styles.pillWarn, pressed && styles.pressed]}>
            <Text style={styles.pillText}>{`${mist.text} ›`}</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {(notice || error) && (
        <View style={styles.toastWrap} pointerEvents="none">
          <Text style={[styles.toast, !notice && styles.toastError]} accessibilityLiveRegion="polite">
            {notice ?? error}
          </Text>
        </View>
      )}

      <Sheet visible={open === 'mist'} onClose={() => setOpen(null)}>
        <SurgeCard surge={state.surge} gameDay={state.gameDay} busy={busy} onRest={rest} />
      </Sheet>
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
          onMist={() => setOpen('mist')}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.ink },
  sky: { backgroundColor: SKY },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 12, paddingTop: 8 },
  pill: {
    backgroundColor: UI.panel,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.55)',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pillWarn: { borderColor: UI.ember, backgroundColor: 'rgba(110,30,20,0.85)' },
  pillText: { color: UI.text, fontSize: 12, fontWeight: '600' },
  toastWrap: { position: 'absolute', left: 12, right: 12, bottom: 12 },
  toast: {
    color: UI.text,
    backgroundColor: 'rgba(28,35,64,0.95)',
    borderColor: UI.goldLine,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontSize: 14,
    overflow: 'hidden',
  },
  toastError: { backgroundColor: 'rgba(160,30,30,0.92)', borderColor: UI.ember },
  error: { color: '#fff', backgroundColor: 'rgba(160,30,30,0.85)', borderRadius: 8, padding: 10 },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,10,20,0.45)' },
  panel: {
    maxHeight: '80%',
    backgroundColor: UI.ink,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 2,
    borderColor: UI.goldLine,
    paddingHorizontal: 16,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', marginTop: 8 },
  panelScroll: { paddingVertical: 12, gap: 14 },
  section: { gap: 8 },
  title: { color: UI.text, fontSize: 20, fontWeight: '800' },
  subtitle: { color: UI.gold, fontSize: 15, fontWeight: '700' },
  body: { color: UI.text, fontSize: 15, lineHeight: 21 },
  statusText: { color: UI.text, fontSize: 15, fontWeight: '600' },
  muted: { color: UI.muted, fontSize: 13 },
  hint: { color: UI.muted, fontSize: 12, textAlign: 'center' },
  surgeResult: { gap: 4, backgroundColor: 'rgba(120,130,160,0.2)', borderRadius: 8, padding: 10 },
  button: { backgroundColor: UI.gold, borderRadius: 12, minHeight: 48, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  buttonOff: { backgroundColor: '#3A4260' },
  secondaryButton: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: UI.goldLine },
  secondaryText: { color: UI.gold, fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepButton: { backgroundColor: '#2F3A50', borderRadius: 8, minWidth: 44, minHeight: 40, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: UI.text, fontSize: 16, fontWeight: '700' },
  count: { color: UI.text, fontSize: 18, fontWeight: '700', minWidth: 36, textAlign: 'center' },
  link: { paddingVertical: 8 },
  linkText: { color: UI.gold, fontSize: 15, fontWeight: '600' },
  close: { alignItems: 'center', justifyContent: 'center', minHeight: 48, marginBottom: 4 },
});
