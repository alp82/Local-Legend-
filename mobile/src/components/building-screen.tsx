// A full-screen building view on a painted background (UI Assets/Building screen - *.png): the
// building stands on the plaza at the top, and its details fill the framed panel below.
// Two looks are being tried side by side: 'terrace' (Treasury) and 'balcony' (Barracks).
//
// Each background is cut into a top, a plain middle and a bottom slice (assets/kingdom/screens/).
// The middle stretches to the phone's height, so the painted top and the frame's corners keep
// their shape on any screen.

import { type ReactNode, useEffect, useState } from 'react';
import {
  Animated,
  Image,
  type ImageSourcePropType,
  Modal,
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
import { UI } from './theme';

export type ScreenTheme = 'terrace' | 'balcony';

const W = 941;
const TOP_H = 1100;
const BOTTOM_H = 372;

const THEMES: Record<
  ScreenTheme,
  {
    top: ImageSourcePropType;
    mid: ImageSourcePropType;
    bottom: ImageSourcePropType;
    /** The compass rose the building stands on, in background pixels. */
    plaza: { x: number; y: number };
    /** Where the panel's content starts, in background pixels. */
    panelTop: number;
    /** Space kept free above the bottom edge for the frame's ornaments, in background pixels. */
    panelBottom: number;
    /** The background's navy, behind everything. */
    color: string;
  }
> = {
  terrace: {
    top: require('@/assets/kingdom/screens/terrace-top.jpg'),
    mid: require('@/assets/kingdom/screens/terrace-mid.jpg'),
    bottom: require('@/assets/kingdom/screens/terrace-bottom.jpg'),
    plaza: { x: 485, y: 480 },
    panelTop: 800,
    panelBottom: 100,
    color: '#1C2749',
  },
  balcony: {
    top: require('@/assets/kingdom/screens/balcony-top.jpg'),
    mid: require('@/assets/kingdom/screens/balcony-mid.jpg'),
    bottom: require('@/assets/kingdom/screens/balcony-bottom.jpg'),
    plaza: { x: 490, y: 515 },
    panelTop: 830,
    panelBottom: 110,
    color: '#1B2548',
  },
};

export type ScreenStat = { icon?: ImageSourcePropType | null; label: string; now: string; next?: string | null };

export type BuildingScreenProps = {
  theme: ScreenTheme;
  onClose: () => void;
  title: string;
  levelLine: string;
  description: string;
  art?: ImageSourcePropType;
  /** What the building does at this level and the next, such as storage caps. */
  stats?: ScreenStat[];
  cost?: Partial<Resources>;
  balances?: Resources;
  xp?: number;
  action?: CardAction;
  hint?: string | null;
  children?: ReactNode;
  /** Drawn over the whole screen, such as a unit's card opened from the Barracks. */
  overlay?: ReactNode;
};

export function BuildingScreen(props: BuildingScreenProps) {
  const { theme, onClose, title, levelLine, description, art, stats, cost, balances, xp, action, hint, children, overlay } = props;
  const t = THEMES[theme];
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const s = width / W;
  const topH = TOP_H * s;
  const bottomH = BOTTOM_H * s;
  const midH = Math.max(0, height - topH - bottomH);
  const [rise] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.spring(rise, { toValue: 1, friction: 8, tension: 70, useNativeDriver: true }).start();
  }, [rise]);

  const artW = width * 0.6;
  const artH = artW * 0.86;
  const costItems = cost ? RESOURCES.filter((r) => (cost[r.key] ?? 0) > 0) : [];
  const fmt = new Intl.NumberFormat('en-US');

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.root, { backgroundColor: t.color }]}>
        {/* Background: top, stretched plain middle, bottom. Bundled images need explicit sizes. */}
        <Image source={t.top} style={{ position: 'absolute', top: 0, left: 0, width, height: topH }} />
        <Image source={t.mid} style={{ position: 'absolute', top: topH, left: 0, width, height: midH }} resizeMode="stretch" />
        <Image source={t.bottom} style={{ position: 'absolute', bottom: 0, left: 0, width, height: bottomH }} />

        {art && (
          <Animated.Image
            source={art}
            resizeMode="contain"
            style={{
              position: 'absolute',
              left: t.plaza.x * s - artW / 2,
              top: t.plaza.y * s - artH * 0.72,
              width: artW,
              height: artH,
              opacity: rise,
              transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
            }}
          />
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to the kingdom"
          onPress={onClose}
          hitSlop={8}
          style={({ pressed }) => [styles.back, { top: insets.top + 8 }, pressed && styles.pressed]}>
          <Text style={styles.backText}>‹ Kingdom</Text>
        </Pressable>

        <View
          style={{
            position: 'absolute',
            top: t.panelTop * s,
            bottom: t.panelBottom * s + insets.bottom,
            left: 22 + 20 * s,
            right: 22 + 20 * s,
          }}>
          <ScrollView contentContainerStyle={styles.panel} showsVerticalScrollIndicator={false}>
            <View style={styles.heading} accessibilityRole="header">
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.level}>{levelLine}</Text>
            </View>
            <View style={styles.rule} />
            <Text style={styles.description}>{description}</Text>

            {stats && stats.length > 0 && (
              <View style={styles.stats}>
                {stats.map((st) => (
                  <View
                    key={st.label}
                    style={styles.statRow}
                    accessible
                    accessibilityLabel={`${st.label}: ${st.now}${st.next ? `, next level ${st.next}` : ''}`}>
                    {st.icon ? <Image source={st.icon} style={styles.statIcon} /> : <View style={styles.statIcon} />}
                    <Text style={styles.statLabel}>{st.label}</Text>
                    <Text style={styles.statNow}>{st.now}</Text>
                    {st.next ? <Text style={styles.statNext}>{`→ ${st.next}`}</Text> : null}
                  </View>
                ))}
              </View>
            )}

            {(costItems.length > 0 || !!xp) && (
              <View style={styles.costRow}>
                {costItems.map((r) => {
                  const amount = cost?.[r.key] ?? 0;
                  const short = balances ? balances[r.key] < amount : false;
                  return (
                    <View key={r.key} style={styles.costCol} accessible accessibilityLabel={`${fmt.format(amount)} ${r.label.toLowerCase()}`}>
                      <Image source={r.icon} style={styles.costIcon} />
                      <Text style={[styles.costText, short && styles.short]}>{fmt.format(amount)}</Text>
                    </View>
                  );
                })}
                {!!xp && (
                  <View style={styles.costCol} accessible accessibilityLabel={`Gives ${xp} XP`}>
                    <Text style={styles.glyph}>★</Text>
                    <Text style={styles.costText}>{`+${xp} XP`}</Text>
                  </View>
                )}
              </View>
            )}

            {action && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: action.disabled }}
                disabled={action.disabled}
                onPress={action.onPress}
                style={({ pressed }) => [styles.button, action.disabled && styles.buttonOff, pressed && styles.buttonPressed]}>
                {!action.disabled && <View style={styles.buttonShine} pointerEvents="none" />}
                <Text style={[styles.buttonText, action.disabled && styles.buttonTextOff]}>{action.label}</Text>
              </Pressable>
            )}
            {hint ? <Text style={styles.hint}>{hint}</Text> : null}
            {children}
          </ScrollView>
        </View>
        {overlay}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  pressed: { opacity: 0.7 },
  back: {
    position: 'absolute',
    left: 12,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: 'rgba(20,26,51,0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255,226,154,0.55)',
    justifyContent: 'center',
  },
  backText: { color: UI.text, fontSize: 15, fontWeight: '700' },
  panel: { paddingTop: 8, paddingBottom: 12, gap: 12 },
  heading: { alignItems: 'center' },
  title: {
    color: '#F6E7C1',
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 0.5,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  level: { color: UI.gold, fontSize: 16, fontWeight: '800', marginTop: 2 },
  rule: { alignSelf: 'center', width: '50%', height: 1, backgroundColor: 'rgba(232,178,58,0.5)' },
  description: { color: '#D6D9E4', fontSize: 15, lineHeight: 21, textAlign: 'center' },
  stats: {
    gap: 6,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.3)',
  },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statIcon: { width: 30, height: 30 },
  statLabel: { flex: 1, color: UI.muted, fontSize: 14 },
  statNow: { color: UI.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statNext: { color: '#8CE08A', fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  costRow: { flexDirection: 'row', justifyContent: 'space-evenly', flexWrap: 'wrap', rowGap: 8 },
  costCol: { alignItems: 'center', minWidth: 60, gap: 2 },
  costIcon: { width: 40, height: 40 },
  glyph: { color: UI.gold, fontSize: 30, lineHeight: 40, height: 40 },
  costText: { color: UI.text, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  short: { color: '#FF8A75' },
  button: {
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#E8C46A',
    backgroundColor: '#2563C9',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  buttonShine: { position: 'absolute', top: 0, left: 0, right: 0, height: '48%', backgroundColor: 'rgba(255,255,255,0.14)' },
  buttonPressed: { backgroundColor: '#1D4FA3' },
  buttonOff: { backgroundColor: '#2F3550', borderColor: '#5B5F78' },
  buttonText: {
    color: UI.text,
    fontSize: 20,
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 1 },
  },
  buttonTextOff: { color: '#9EA3B8', textShadowRadius: 0 },
  hint: { color: UI.muted, fontSize: 13, textAlign: 'center' },
});
