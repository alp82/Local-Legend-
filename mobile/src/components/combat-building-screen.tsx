// The screen every building of the kingdom opens,
// on the painted template (UI Assets/Template - building screen.png, 941 × 1672): the building on
// the plaza, its name and Lv. N → Lv. N+1, what it does now and next, the cost, Upgrade, and below
// that the units it trains (or other rows, like the Walls' forecast), each opening its own screen.
//
// The template is cut in three (assets/kingdom/screens/building-*.jpg): the top down to just
// below Upgrade, a plain strip that stretches to hold the rows drawn in code, and the frame's
// bottom. Painted slots are filled in place; the cost row is redrawn over its painted box so
// it can hold four or five resources.

import { type ReactNode, useEffect, useState } from 'react';
import {
  Animated,
  Image,
  type ImageSourcePropType,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Resources } from '@/lib/rules.generated';

import type { CardAction } from './building-card';
import { RESOURCES } from './game-hud';
import { LAIR_ART } from './lair-ui';
import { FONT, UI } from './theme';
import { BackButton } from './ui';
import { AppWindow } from './window';

const TOP = require('@/assets/kingdom/screens/building-top.jpg');
const MID = require('@/assets/kingdom/screens/building-mid.jpg');
const BOTTOM = require('@/assets/kingdom/screens/building-bottom.jpg');
const W = 941;
const TOP_H = 1228;
const BOTTOM_H = 202;
/** The template's own navy at its bottom edge, so nothing below the frame shows a seam. */
const NAVY = '#03172F';
const CREAM = UI.cream;

export const SCREEN_ICONS = {
  swords: require('@/assets/ui/icon-swords.png'),
  shield: require('@/assets/ui/icon-shield.png'),
  castle: require('@/assets/ui/icon-castle.png'),
};

type Box = { x: number; y: number; w: number; h: number };
const SLOTS = {
  title: { x: 170, y: 516, w: 600, h: 92 },
  lvA: { x: 312, y: 608, w: 136, h: 42 },
  lvB: { x: 500, y: 608, w: 136, h: 42 },
  statText: { x: 222, y: 700, w: 540, h: 114 },
  octagon: { x: 114, y: 720, w: 82, h: 76 },
  arrows: { x: 770, y: 716, w: 70, h: 84 },
  cost: { x: 92, y: 902, w: 758, h: 112 },
  button: { x: 172, y: 1062, w: 598, h: 102 },
} satisfies Record<string, Box>;

export type CombatStat = { label: string; now: string; next?: string | null };

/** A row under Upgrade: a unit it trains, or another thing to open. */
export type CombatRow = {
  key: string;
  title: string;
  /** On the left: a picture filling its frame, an icon standing in it, or a glyph when there's no painting yet. */
  thumb?: ImageSourcePropType | null;
  icon?: ImageSourcePropType;
  glyph?: string;
  pills: { icon: ImageSourcePropType; text: string }[];
  note?: string;
  /** Green when the row is something you can do now. */
  ready?: boolean;
  onPress: () => void;
};

export function CombatBuildingScreen({
  onClose,
  title,
  levelFrom,
  levelTo,
  art,
  artNote,
  icon,
  stats,
  cost,
  balances,
  xp,
  action,
  hint,
  costNote = 'Nothing left to upgrade',
  description,
  rowsTitle,
  rows,
  overlay,
}: {
  onClose: () => void;
  title: string;
  levelFrom: string;
  levelTo: string;
  art?: ImageSourcePropType;
  /** On a tag at the painting's foot: that the next level looks new, or which one will. */
  artNote?: string | null;
  /** Shown in the octagon next to the stats. */
  icon: ImageSourcePropType;
  stats: CombatStat[];
  cost?: Partial<Resources>;
  balances?: Resources;
  xp?: number;
  action?: CardAction;
  /** Why it can't be built or upgraded now, under the button. */
  hint?: string | null;
  /** In the price's place when there's none. */
  costNote?: string;
  /** What the building does, under Upgrade. */
  description?: string;
  rowsTitle?: string;
  rows: CombatRow[];
  /** Drawn over the whole screen: a unit's screen opened from a row. */
  overlay?: ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const s = width / W;
  const at = (b: Box) => ({ position: 'absolute' as const, left: b.x * s, top: b.y * s, width: b.w * s, height: b.h * s });
  const f = (px: number) => Math.max(9, px * s);
  const [rise] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.spring(rise, { toValue: 1, friction: 8, tension: 70, useNativeDriver: true }).start();
  }, [rise]);

  const fmt = new Intl.NumberFormat('en-US');
  const costItems = cost ? RESOURCES.filter((r) => (cost[r.key] ?? 0) > 0) : [];
  const hasNext = stats.some((st) => st.next);
  const rowH = 200 * s;
  // The plain strip stretches to hold the rows, and at least to the bottom of the screen, so the
  // frame always reaches the bottom on a tall phone.
  const fillH = Math.max(20 * s, height - TOP_H * s - BOTTOM_H * s - insets.bottom);
  const artW = width * 0.56;
  const artH = artW * 0.8;

  return (
    <AppWindow onClose={onClose}>
      <View style={styles.root}>
        <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
          <View style={{ width, height: TOP_H * s }}>
            <Image source={TOP} style={{ position: 'absolute', left: 0, top: 0, width, height: TOP_H * s }} />
            {art && (
              <Animated.Image
                source={art}
                resizeMode="contain"
                style={{
                  position: 'absolute',
                  left: width / 2 - artW / 2,
                  // Stands on the plaza, just clear of the crest (y ≈ 445).
                  top: 462 * s - artH,
                  width: artW,
                  height: artH,
                  opacity: rise,
                  transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
                }}
              />
            )}

            {art && artNote && (
              <View style={[styles.artNote, { top: 414 * s }]} pointerEvents="none">
                <Text style={[styles.artNoteText, { fontSize: f(26) }]}>{artNote}</Text>
              </View>
            )}

            <View style={[at(SLOTS.title), styles.center]} accessibilityRole="header">
              <Text style={[styles.title, { fontSize: f(52) }]} numberOfLines={1} adjustsFontSizeToFit>
                {title}
              </Text>
            </View>
            <View style={[at(SLOTS.lvA), styles.center]}>
              <Text style={[styles.level, { fontSize: f(26) }]} numberOfLines={1} adjustsFontSizeToFit>
                {levelFrom}
              </Text>
            </View>
            <View style={[at(SLOTS.lvB), styles.center]}>
              <Text style={[styles.level, styles.levelNext, { fontSize: f(26) }]} numberOfLines={1} adjustsFontSizeToFit>
                {levelTo}
              </Text>
            </View>

            <View style={[at(SLOTS.octagon), styles.center]}>
              <Image source={icon} style={{ width: 54 * s, height: 54 * s }} />
            </View>
            <View
              style={[at(SLOTS.statText), styles.stats, { gap: 6 * s }]}
              accessible
              accessibilityLabel={stats.map((st) => `${st.label}: ${[st.now, st.next && `next level ${st.next}`].filter(Boolean).join(', ')}`).join('. ')}>
              {stats.slice(0, 2).map((st) => (
                <View key={st.label} style={styles.statRow}>
                  <Text style={[styles.statLabel, { fontSize: f(stats.length > 1 ? 26 : 30) }]} numberOfLines={1}>
                    {st.label}
                  </Text>
                  <Text style={[styles.statNow, { fontSize: f(stats.length > 1 ? 30 : 36) }]}>{st.now}</Text>
                  {st.next ? <Text style={[styles.statNext, { fontSize: f(stats.length > 1 ? 30 : 36) }]}>{` → ${st.next}`}</Text> : null}
                </View>
              ))}
            </View>
            {!hasNext && <View style={[at(SLOTS.arrows), styles.cover]} />}

            <View style={[at(SLOTS.cost), styles.costRow, { borderRadius: 26 * s }]}>
              {costItems.length === 0 && !xp ? (
                <Text style={[styles.muted, { fontSize: f(28) }]}>{costNote}</Text>
              ) : (
                <>
                  {costItems.map((r) => {
                    const amount = cost?.[r.key] ?? 0;
                    const short = balances ? balances[r.key] < amount : false;
                    return (
                      <View key={r.key} style={[styles.costItem, { gap: 6 * s }]} accessible accessibilityLabel={`${fmt.format(amount)} ${r.label.toLowerCase()}`}>
                        <Image source={r.icon} style={{ width: 66 * s, height: 66 * s }} />
                        <Text style={[styles.costText, short && styles.short, { fontSize: f(32) }]}>{fmt.format(amount)}</Text>
                      </View>
                    );
                  })}
                  {!!xp && (
                    <View style={[styles.costItem, { gap: 6 * s }]} accessible accessibilityLabel={`Gives ${xp} XP`}>
                      <Image source={LAIR_ART.xp} style={{ width: 76 * s, height: 66 * s }} resizeMode="contain" />
                      <Text style={[styles.costText, { fontSize: f(32) }]}>{`+${fmt.format(xp)}`}</Text>
                    </View>
                  )}
                </>
              )}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !action || action.disabled }}
              disabled={!action || action.disabled}
              onPress={action?.onPress}
              style={({ pressed }) => [at(SLOTS.button), styles.center, pressed && styles.pressed]}>
              {(!action || action.disabled) && <View style={[StyleSheet.absoluteFill, styles.buttonOff, { borderRadius: 16 * s }]} />}
              <Text style={[styles.buttonText, { fontSize: f(46) }, (!action || action.disabled) && styles.buttonTextOff]} numberOfLines={1} adjustsFontSizeToFit>
                {action?.label ?? 'Upgrade'}
              </Text>
            </Pressable>
          </View>

          <View style={{ width, minHeight: fillH }}>
            <Image source={MID} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} resizeMode="stretch" />
            <View style={{ paddingHorizontal: 78 * s, paddingTop: 12 * s, paddingBottom: 24 * s, gap: 18 * s }}>
              {hint ? <Text style={[styles.hint, { fontSize: f(28), lineHeight: f(38) }]}>{hint}</Text> : null}
              {description ? <Text style={[styles.description, { fontSize: f(30), lineHeight: f(42) }]}>{description}</Text> : null}
              {rowsTitle && rows.length > 0 && <Text style={[styles.rowsTitle, { fontSize: f(30) }]}>{rowsTitle}</Text>}
              {rows.map((row) => (
                <Pressable
                  key={row.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${row.title}. ${row.pills.map((p) => p.text).join(', ')}${row.note ? `. ${row.note}` : ''}`}
                  onPress={row.onPress}
                  style={({ pressed }) => [styles.row, { minHeight: rowH, borderRadius: 26 * s, padding: 20 * s, gap: 26 * s }, pressed && styles.pressed]}>
                  {row.thumb ? (
                    <View style={[styles.thumbFrame, { width: 150 * s, height: 150 * s, borderRadius: 14 * s, overflow: 'hidden' }]}>
                      <Image source={row.thumb} style={{ width: '100%', height: '100%' }} />
                    </View>
                  ) : (
                    <View style={[styles.thumbFrame, styles.center, { width: 150 * s, height: 150 * s, borderRadius: 14 * s }]}>
                      {row.icon ? (
                        <Image source={row.icon} style={{ width: 110 * s, height: 110 * s }} resizeMode="contain" />
                      ) : (
                        <Text style={{ fontSize: f(70) }}>{row.glyph ?? '❔'}</Text>
                      )}
                    </View>
                  )}
                  <View style={[styles.flex, { gap: 12 * s }]}>
                    <Text style={[styles.rowTitle, { fontSize: f(36) }]} numberOfLines={1}>
                      {row.title}
                    </Text>
                    {row.pills.length > 0 && (
                      <View style={[styles.pills, { gap: 14 * s }]}>
                        {row.pills.map((p) => (
                          <View key={p.text} style={[styles.pill, { paddingHorizontal: 16 * s, paddingVertical: 6 * s, gap: 8 * s, borderRadius: 24 * s }]}>
                            <Image source={p.icon} style={{ width: 34 * s, height: 34 * s }} />
                            <Text style={[styles.pillText, { fontSize: f(26) }]}>{p.text}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                    {row.note ? (
                      <Text style={[styles.rowNote, row.ready && styles.ready, { fontSize: f(24) }]} numberOfLines={3}>
                        {row.note}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.chevron, { fontSize: f(56) }]}>›</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <Image source={BOTTOM} style={{ width, height: BOTTOM_H * s }} />
          <View style={{ height: insets.bottom }} />
        </ScrollView>

        <BackButton label="Kingdom" accessibilityLabel="Back to the kingdom" onPress={onClose} />
        {overlay}
      </View>
    </AppWindow>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NAVY },
  center: { alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  pressed: { opacity: 0.75 },
  title: {
    color: CREAM,
    fontFamily: FONT.title,
    fontWeight: '800',
    letterSpacing: 0.5,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  artNote: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UI.goldLine,
    backgroundColor: UI.panel,
  },
  artNoteText: { color: UI.goldText, fontWeight: '800' },
  level: { color: UI.goldText, fontWeight: '800' },
  levelNext: { color: UI.good },
  stats: { justifyContent: 'center' },
  statRow: { flexDirection: 'row', alignItems: 'baseline' },
  statLabel: { flex: 1, color: UI.text, fontWeight: '600' },
  statNow: { color: CREAM, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statNext: { color: UI.good, fontWeight: '800', fontVariant: ['tabular-nums'] },
  cover: { backgroundColor: UI.well },
  costRow: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    backgroundColor: UI.well,
  },
  costItem: { flexDirection: 'row', alignItems: 'center' },
  costText: { color: CREAM, fontWeight: '800', fontVariant: ['tabular-nums'] },
  short: { color: UI.bad },
  muted: { color: UI.muted },
  buttonOff: { backgroundColor: UI.panel },
  buttonText: {
    color: CREAM,
    fontFamily: FONT.title,
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 1 },
  },
  buttonTextOff: { color: UI.muted, textShadowRadius: 0 },
  hint: { color: UI.goldText, fontWeight: '700', textAlign: 'center', paddingHorizontal: 8 },
  description: { color: UI.text, textAlign: 'center', paddingHorizontal: 8 },
  rowsTitle: { color: UI.goldText, fontWeight: '800', letterSpacing: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: UI.well,
    borderWidth: 1.5,
    borderColor: UI.line,
  },
  thumbFrame: { backgroundColor: UI.raised, borderWidth: 1.5, borderColor: UI.goldLine },
  rowTitle: { color: CREAM, fontFamily: FONT.title, fontWeight: '800' },
  pills: { flexDirection: 'row', flexWrap: 'wrap' },
  pill: { flexDirection: 'row', alignItems: 'center', backgroundColor: UI.well, borderWidth: 1, borderColor: UI.lineSoft },
  pillText: { color: CREAM, fontWeight: '800', fontVariant: ['tabular-nums'] },
  rowNote: { color: UI.muted, fontWeight: '600' },
  ready: { color: UI.good },
  chevron: { color: UI.gold, fontWeight: '700', marginTop: -4 },
});
