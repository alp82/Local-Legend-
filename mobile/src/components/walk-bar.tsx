// The map screen's HUD below the top bar (UI Assets/Example - map screen.png):
// - MapStats: three chips, today's walk, the land held, and the Mist (tap to change how thick it is).
// - WalkBar: the bottom of the map. Closed, it is a slim Activity tab (today's km, and the chests
//   left to find) on the left and the round shoe button on the right, under the map's buttons, so
//   the map shows as much as it can; the shoe starts and stops tracking in one tap, and pulses
//   while it tracks. Tap the tab or swipe it up for the full panel: a title and a line about
//   walking with the shoe beside them, today's walk, the week's next goal, today's detours, the
//   lairs in the Mist, and the map's actions (Reclaim, Magic). During the first steps
//   (docs/tutorial.md), a gold ring and a tag point at the shoe until the first walk.
// Shows what the server returns; the app never computes a reward.

import { useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  LayoutAnimation,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import type { Camp } from '@/lib/armyApi';
import { CAMP_NAMES, campPlace, defenseText, lairPossibilities } from '@/lib/army';
import { offerLabel, offerPlace, offerTitle, REWARD_COLORS } from '@/lib/detours';
import type { DetourOffer } from '@/lib/detoursApi';
import type { Economy, WeekGoals } from '@/lib/economyApi';
import { acres, pitches } from '@/lib/format';

import { DialogCard } from './dialog-card';
import { TapHint } from './tap-hint';
import { FONT, RADIUS, UI } from './theme';

const ICON_SHOE = require('@/assets/hud/running-shoe.png');
const ICON_STEPS = require('@/assets/ui/icon-steps.png');
const ICON_FLAG = require('@/assets/ui/icon-flag.png');
const ICON_MIST = require('@/assets/ui/icon-mist.png');
const ICON_CHEST = require('@/assets/map/cache-chest.png');

function km(value: number) {
  return value.toFixed(value < 100 ? 1 : 0);
}

/** Today's walk, the land held, and the Mist, under the top bar. */
export function MapStats({
  todayKm,
  landM2,
  mistLabel,
  onMist,
}: {
  todayKm: number | null;
  /** The land held, in square meters; shown in acres, the realm's unit. */
  landM2: number | null;
  mistLabel: string;
  onMist: () => void;
}) {
  const [landOpen, setLandOpen] = useState(false);
  return (
    <View style={styles.stats} pointerEvents="box-none">
      <View style={styles.chip} accessible accessibilityLabel={`Walked today: ${todayKm === null ? 'loading' : `${km(todayKm)} kilometers`}`}>
        <Image source={ICON_STEPS} style={styles.chipIcon} />
        <Text style={styles.chipText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {`Today: ${todayKm === null ? '…' : `${km(todayKm)} km`}`}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Land: ${landM2 === null ? 'under the Mist' : acres(landM2)}`}
        accessibilityHint="Says how big that is"
        disabled={landM2 === null}
        onPress={() => setLandOpen(true)}
        style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
        <Image source={ICON_FLAG} style={styles.chipIcon} />
        <Text style={styles.chipText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {`Land: ${landM2 === null ? '…' : acres(landM2)}`}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={mistLabel}
        accessibilityHint="Changes how thick the Mist is"
        onPress={onMist}
        style={({ pressed }) => [styles.chip, styles.mistChip, pressed && styles.pressed]}>
        <Image source={ICON_MIST} style={styles.chipIcon} />
        <Text style={styles.chipText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {mistLabel}
        </Text>
      </Pressable>
      {landOpen && landM2 !== null && (
        <DialogCard
          dialog={{
            tone: 'gold',
            kicker: 'Your realm',
            icon: ICON_FLAG,
            title: acres(landM2),
            body: `That's ${pitches(landM2)}. An acre is about half a football pitch.\n\nEvery street you walk for the first time claims a strip 60 m wide; walking it again keeps it yours.`,
          }}
          onClose={() => setLandOpen(false)}
        />
      )}
    </View>
  );
}

export type WalkAction = { key: string; label: string; on?: boolean; onPress: () => void };

type Props = {
  tracking: boolean;
  onToggleTracking: () => void;
  open: boolean;
  onOpen: (open: boolean) => void;
  today: Economy['today'] | null;
  week: WeekGoals | undefined;
  offers: DetourOffer[];
  onOffer: (id: number) => void;
  camps: Camp[];
  onCamp: (id: number) => void;
  actions: WalkAction[];
  /** The first steps point at the shoe. */
  pointShoe?: boolean;
};

/** Below this drag, in dp, a swipe on the bar is a tap. */
const SWIPE = 16;

export function WalkBar({ tracking, onToggleTracking, open, onOpen, today, week, offers, onOffer, camps, onCamp, actions, pointShoe }: Props) {
  const { height } = useWindowDimensions();
  const setOpen = (next: boolean) => {
    if (next === open) return;
    LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
    onOpen(next);
  };
  // Swipe up to open, down to close.
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > SWIPE && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_, g) => {
          const next = g.dy < -SWIPE ? true : g.dy > SWIPE ? false : open;
          if (next === open) return;
          LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
          onOpen(next);
        },
      }),
    [open, onOpen],
  );

  const goal = week ? (week.goals.find((g) => !g.done) ?? week.goals[week.goals.length - 1]) : null;
  const lairs = camps.filter((c) => !c.defeated);
  const collected = offers.filter((o) => o.collectedAt).length;
  const walkedToday = today ? today.usualKm + today.newGroundKm : 0;
  const left = offers.length - collected;

  // Round on its own, under the round map buttons; wider inside the open panel.
  const shoe = (round: boolean) => (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel="Track my walk"
      accessibilityState={{ checked: tracking }}
      onPress={onToggleTracking}
      style={({ pressed }) => [styles.shoe, round && styles.shoeRound, tracking && styles.shoeOn, pressed && styles.pressed]}>
      <Image source={ICON_SHOE} style={round ? styles.shoeIconRound : styles.shoeIcon} />
      {tracking && (
        <View style={styles.stopBadge}>
          <View style={styles.stopSquare} />
        </View>
      )}
    </Pressable>
  );

  if (!open) {
    return (
      <View style={styles.closed} pointerEvents="box-none">
        <Pressable
          {...swipe.panHandlers}
          accessibilityRole="button"
          accessibilityState={{ expanded: false }}
          accessibilityLabel={`${tracking ? 'Walking' : 'Activity'}: ${km(walkedToday)} kilometers today${left > 0 ? `, ${left} chest${left === 1 ? '' : 's'} to find` : ''}`}
          accessibilityHint="Shows detours, lairs and goals"
          onPress={() => setOpen(true)}
          hitSlop={6}
          style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
          <Text style={styles.tabChevron}>⌃</Text>
          {tracking && <View style={styles.liveDot} />}
          <Text style={styles.tabTitle} numberOfLines={1}>
            {tracking ? 'Walking' : 'Activity'}
          </Text>
          <Text style={styles.tabLine} numberOfLines={1}>{`· ${km(walkedToday)} km`}</Text>
          {left > 0 && (
            <View style={styles.tabBadge}>
              <Image source={ICON_CHEST} style={styles.tabBadgeIcon} />
              <Text style={styles.tabBadgeText}>{left}</Text>
            </View>
          )}
        </Pressable>
        <View>
          <Pulse on={tracking || !!pointShoe} gold={!tracking} />
          {shoe(true)}
          {pointShoe && !tracking && <TapHint text="Tap to walk" arrow="right" style={styles.shoeHint} />}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.bar} {...swipe.panHandlers}>
      {/* The tab on the top edge: which way the bar opens. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? 'Show less' : 'Show more'}
        onPress={() => setOpen(!open)}
        hitSlop={10}
        style={styles.handle}>
        <Text style={styles.handleText}>{open ? '⌄' : '⌃'}</Text>
      </Pressable>

      <View style={styles.main}>
        <Pressable
          style={styles.flex}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityHint={open ? 'Hides your walk details' : 'Shows detours, lairs and goals'}
          onPress={() => setOpen(!open)}>
          <Text style={styles.title} numberOfLines={1}>
            {tracking ? 'Walking' : 'Activity Tracking'}
          </Text>
          <Text style={styles.line} numberOfLines={2}>
            {tracking
              ? `${km(walkedToday)} km today. Tap the shoe to stop.`
              : 'Turn your walk into new land, resources and discoveries.'}
          </Text>
        </Pressable>
        {shoe(false)}
      </View>

      {open && (
        <ScrollView style={[styles.scroll, { maxHeight: height * 0.42 }]} contentContainerStyle={styles.details} showsVerticalScrollIndicator={false}>
          {today && (
            <View style={styles.boxes}>
              <Box label="New ground" value={`${today.newGroundKm.toFixed(2)} km`} />
              <Box label="Own land" value={`${today.usualPaidKm.toFixed(1)} / ${today.usualCapKm.toFixed(0)} km`} />
            </View>
          )}

          {week && goal && (
            <View style={styles.section}>
              <Text style={styles.heading}>This week</Text>
              <View style={styles.goalRow}>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.round(Math.min(1, week.km / goal.km) * 100)}%` }]} />
                </View>
                <Text style={styles.goalText}>
                  {goal.done ? 'All goals reached' : `${km(week.km)} / ${goal.km} km · +${goal.xp} XP`}
                </Text>
              </View>
            </View>
          )}

          {offers.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.heading}>{`Detours today · ${collected} of ${offers.length}`}</Text>
              {offers.map((o) => (
                <Pressable
                  key={o.id}
                  accessibilityRole="button"
                  accessibilityHint="Shows it on the map"
                  onPress={() => onOffer(o.id)}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                  <View style={[styles.dot, { backgroundColor: REWARD_COLORS[o.rewardKind] }, o.collectedAt && styles.faded]} />
                  <View style={styles.flex}>
                    <Text style={[styles.rowTitle, o.collectedAt && styles.faded]} numberOfLines={1}>
                      {offerTitle(o)}
                    </Text>
                    <Text style={styles.rowLine} numberOfLines={1}>
                      {offerPlace(o)}
                    </Text>
                  </View>
                  <Text style={[styles.tag, o.collectedAt && styles.tagDone]}>{offerLabel(o)}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {lairs.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.heading}>Lairs in the Mist</Text>
              {lairs.map((c) => (
                <Pressable
                  key={c.id}
                  accessibilityRole="button"
                  accessibilityHint="Opens the lair"
                  onPress={() => onCamp(c.id)}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                  <View style={[styles.dot, styles.lairDot]} />
                  <View style={styles.flex}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {CAMP_NAMES[c.kind]}
                    </Text>
                    <Text style={styles.rowLine} numberOfLines={1}>
                      {`${campPlace(c)} · ${(c.distanceM / 1000).toFixed(1)} km from home`}
                    </Text>
                  </View>
                  <Text style={[styles.tag, styles.tagLair]}>{defenseText(lairPossibilities(c))}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {actions.length > 0 && (
            <View style={styles.actions}>
              {actions.map((a) => (
                <Pressable
                  key={a.key}
                  accessibilityRole="button"
                  onPress={a.onPress}
                  style={({ pressed }) => [styles.action, a.on && styles.actionOn, pressed && styles.pressed]}>
                  <Text style={styles.actionText}>{a.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

/** A ring that swells and fades around the shoe while it tracks, so a glance tells it's on; gold when it calls for a first walk. */
function Pulse({ on, gold }: { on: boolean; gold?: boolean }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!on) return;
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled || reduce) return;
        loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }));
        loop.start();
      });
    return () => {
      cancelled = true;
      loop?.stop();
      t.setValue(0);
    };
  }, [on, t]);
  if (!on) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pulse,
        gold && styles.pulseGold,
        {
          opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
          transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }],
        },
      ]}
    />
  );
}

function Box({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.box}>
      <Text style={styles.boxLabel}>{label}</Text>
      <Text style={styles.boxValue}>{value}</Text>
    </View>
  );
}

const SHOE_BUTTON = 60;
/** The closed tab's height: a fifth of the open panel's. */
const TAB_HEIGHT = 40;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.75 },
  faded: { opacity: 0.45 },

  stats: { flexDirection: 'row', gap: 6, paddingHorizontal: 12 },
  // Each chip as wide as its text, the room left shared out.
  chip: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 36,
    paddingHorizontal: 5,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.panel,
  },
  mistChip: { borderColor: UI.magic, backgroundColor: 'rgba(52,30,84,0.88)' },
  chipIcon: { width: 20, height: 20 },
  chipText: { flexShrink: 1, color: UI.cream, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },

  // Closed: the tab on the left, the shoe on the right, the map between.
  closed: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 },
  tab: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: TAB_HEIGHT,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: TAB_HEIGHT / 2,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(16,36,58,0.95)',
    marginBottom: (SHOE_BUTTON - TAB_HEIGHT) / 2,
  },
  tabChevron: { color: UI.gold, fontSize: 16, fontWeight: '800', marginTop: 4 },
  tabTitle: { color: UI.cream, fontFamily: FONT.title, fontSize: 16, fontWeight: '700' },
  tabLine: { flexShrink: 1, color: UI.text, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: UI.ember },
  tabBadgeIcon: { width: 16, height: 16 },
  tabBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 2, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10, backgroundColor: 'rgba(232,178,58,0.18)', borderWidth: 1, borderColor: UI.goldLine },
  tabBadgeText: { color: UI.goldText, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pulse: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: SHOE_BUTTON,
    height: SHOE_BUTTON,
    borderRadius: SHOE_BUTTON / 2,
    borderWidth: 3,
    borderColor: UI.ember,
  },
  pulseGold: { borderColor: UI.gold },
  // To the left of the shoe, at its middle.
  shoeHint: { position: 'absolute', right: SHOE_BUTTON + 6, top: SHOE_BUTTON / 2 - 15, width: 140, justifyContent: 'flex-end' },

  bar: {
    borderRadius: RADIUS.card + 2,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(16,36,58,0.95)',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
  },
  handle: {
    position: 'absolute',
    top: -13,
    alignSelf: 'center',
    width: 44,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.ink,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  handleText: { color: UI.gold, fontSize: 16, fontWeight: '800', lineHeight: 18 },
  main: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { color: UI.cream, fontFamily: FONT.title, fontSize: 20, fontWeight: '700' },
  line: { color: UI.text, fontSize: 13, fontStyle: 'italic', lineHeight: 18, marginTop: 2 },
  shoe: {
    width: SHOE_BUTTON + 12,
    height: SHOE_BUTTON,
    borderRadius: SHOE_BUTTON / 2,
    borderWidth: 2,
    borderColor: '#FFE29A',
    backgroundColor: UI.gold,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: UI.gold,
    shadowOpacity: 0.6,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  shoeOn: { backgroundColor: UI.ember, borderColor: UI.cream, shadowColor: UI.ember },
  shoeIcon: { width: 62, height: 46 },
  shoeRound: { width: SHOE_BUTTON },
  shoeIconRound: { width: 48, height: 36 },
  stopBadge: {
    position: 'absolute',
    right: -4,
    top: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: UI.cream,
    backgroundColor: UI.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopSquare: { width: 8, height: 8, borderRadius: 1.5, backgroundColor: UI.cream },

  scroll: { overflow: 'hidden', marginTop: 12 },
  details: { gap: 14, paddingTop: 2 },
  boxes: { flexDirection: 'row', gap: 8 },
  box: { flex: 1, backgroundColor: UI.well, borderRadius: RADIUS.box, borderWidth: 1, borderColor: UI.lineSoft, paddingVertical: 8, paddingHorizontal: 10 },
  boxLabel: { color: UI.muted, fontSize: 12 },
  boxValue: { color: UI.cream, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'], marginTop: 2 },
  section: { gap: 6 },
  heading: { color: UI.goldText, fontSize: 12, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { flex: 1, height: 8, borderRadius: 4, borderWidth: 1, borderColor: UI.line, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden' },
  fill: { height: '100%', minWidth: 3, backgroundColor: UI.gold },
  goalText: { color: UI.text, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: UI.raised, borderRadius: RADIUS.box, paddingVertical: 8, paddingHorizontal: 10 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(0,0,0,0.35)' },
  lairDot: { backgroundColor: UI.ember },
  rowTitle: { color: UI.cream, fontSize: 15, fontWeight: '700' },
  rowLine: { color: UI.muted, fontSize: 12, marginTop: 1 },
  tag: { color: UI.cream, fontSize: 13, fontWeight: '700', backgroundColor: UI.well, borderRadius: RADIUS.pill, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 3 },
  tagDone: { color: UI.good },
  tagLair: { color: UI.bad },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { borderRadius: RADIUS.button, borderWidth: 1, borderColor: UI.line, backgroundColor: UI.raised, paddingHorizontal: 14, paddingVertical: 9 },
  actionOn: { backgroundColor: UI.action, borderColor: UI.goldLine },
  actionText: { color: UI.cream, fontSize: 14, fontWeight: '700' },
});
