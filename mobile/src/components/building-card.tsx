// The popup card for a building or a mine, styled after the reference card: a painted scene
// on top, a name plate with "Lv. 2 → Lv. 3", a line on what it does, the cost in an inset box,
// and a big Upgrade button, all in a gold frame. The backdrop is the kingdom painting itself,
// zoomed in on the building's own spot, so every card shows where the building stands.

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

import { SCENE } from '@/lib/kingdomScene';
import type { Resources } from '@/lib/rules.generated';

import { RESOURCES } from './game-hud';
import { UI } from './theme';

const SCENE_IMAGE = require('@/assets/kingdom/scene.jpg');
/** Trees and meadow in the painting's lower right: the backdrop for mines out in the city. */
const WILDS = { x: 820, y: 1600 };
/** Steps of a soft fade to the card's color at the bottom of the art (no gradient library). */
const FADE_STEPS = [0.06, 0.12, 0.2, 0.3, 0.42, 0.56, 0.7];
/** How much of the painting (in its pixels) the art panel shows across. */
const BACKDROP_SPAN = 360;
const GOLD_LIGHT = '#FFE29A';

export type CardAction = { label: string; onPress: () => void; disabled: boolean };

export type BuildingCardProps = {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** "Lv. 2 → Lv. 3", "Build · Lv. 1", "Locked · Ruler Lv. 5"… */
  levelLine: string;
  description: string;
  /** The building's painting, standing in front of the backdrop. */
  art?: ImageSourcePropType;
  /** The spot in the kingdom painting to zoom in on; the wilds when left out. */
  focus?: { x: number; y: number };
  /** The building is part of the painting itself: show it sharp, with no art in front. */
  painted?: boolean;
  /** Shown big when there's no art: an empty plot or a locked one. */
  emblem?: 'plus' | 'lock';
  cost?: Partial<Resources>;
  balances?: Resources;
  xp?: number;
  /** What it gives, shown on its own line above the cost: "+3 stone a day". */
  yields?: { icon: ImageSourcePropType | null; text: string };
  action?: CardAction;
  hint?: string | null;
  children?: ReactNode;
};

function Backdrop({ width, height, focus, sharp }: { width: number; height: number; focus: { x: number; y: number }; sharp: boolean }) {
  const z = width / BACKDROP_SPAN;
  const w = SCENE.width * z;
  const h = SCENE.height * z;
  // Center on the spot, a little below the middle, without showing past the painting's edges.
  const left = Math.min(0, Math.max(width - w, width / 2 - focus.x * z));
  const top = Math.min(0, Math.max(height - h, height * 0.55 - focus.y * z));
  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]}>
      <Image source={SCENE_IMAGE} style={{ position: 'absolute', left, top, width: w, height: h }} blurRadius={sharp ? 0 : 3} />
      {/* Darken toward the bottom so the art and the name plate stand out. */}
      <View style={[styles.shade, { opacity: sharp ? 0.08 : 0.25 }]} />
      {FADE_STEPS.map((opacity, i) => (
        <View key={i} style={[styles.fadeStep, { top: `${55 + i * 6.5}%`, opacity }]} />
      ))}
    </View>
  );
}

function Emblem({ kind }: { kind: 'plus' | 'lock' }) {
  return (
    <View style={[styles.emblem, kind === 'plus' ? styles.emblemPlus : styles.emblemLock]}>
      <View style={styles.emblemInner}>
        {kind === 'plus' ? (
          <>
            <View style={styles.plusH} />
            <View style={styles.plusV} />
          </>
        ) : (
          <>
            <View style={styles.shackle} />
            <View style={styles.lockBody}>
              <View style={styles.keyhole} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

export function BuildingCard(props: BuildingCardProps) {
  const { visible, onClose, title, levelLine, description, art, focus, painted, emblem, cost, balances, xp, yields, action, hint, children } = props;
  const { width: screenW, height: screenH } = useWindowDimensions();
  const cardW = Math.min(360, screenW - 32);
  const artH = Math.round(cardW * 0.62);
  const [pop] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) return;
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, friction: 7, tension: 90, useNativeDriver: true }).start();
  }, [visible, pop]);

  const costItems = cost ? RESOURCES.filter((r) => (cost[r.key] ?? 0) > 0) : [];
  const fmt = new Intl.NumberFormat('en-US');

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <Animated.View
          style={[
            styles.card,
            { width: cardW, maxHeight: screenH * 0.88 },
            { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] },
          ]}
          accessibilityViewIsModal>
          <View style={styles.innerFrame}>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              <View style={{ height: artH }}>
                <Backdrop width={cardW - 8} height={artH} focus={focus ?? WILDS} sharp={!!painted} />
                {art ? (
                  <Image source={art} style={[styles.art, { width: cardW * 0.66, height: artH * 0.86 }]} resizeMode="contain" />
                ) : emblem ? (
                  <View style={styles.emblemWrap}>
                    <Emblem kind={emblem} />
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  onPress={onClose}
                  hitSlop={8}
                  style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
                  <Text style={styles.closeText}>✕</Text>
                </Pressable>
              </View>

              <View style={styles.plate} accessibilityRole="header">
                <Text style={styles.title}>{title}</Text>
                <Text style={styles.level}>{levelLine}</Text>
              </View>

              <View style={styles.body}>
                <Text style={styles.description}>{description}</Text>

                {yields && (
                  <View style={styles.yields} accessible accessibilityLabel={`Produces ${yields.text}`}>
                    {yields.icon && <Image source={yields.icon} style={styles.yieldIcon} />}
                    <Text style={styles.yieldText}>{yields.text}</Text>
                  </View>
                )}

                {(costItems.length > 0 || !!xp) && (
                  <View style={styles.costBox} accessible accessibilityLabel={costLabel(cost, xp)}>
                    {costItems.map((r) => {
                      const amount = cost?.[r.key] ?? 0;
                      const short = balances ? balances[r.key] < amount : false;
                      return (
                        <View key={r.key} style={styles.costCol}>
                          <Image source={r.icon} style={styles.costIcon} />
                          <Text style={[styles.costText, short && styles.short]}>{fmt.format(amount)}</Text>
                        </View>
                      );
                    })}
                    {!!xp && (
                      <View style={styles.costCol}>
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
              </View>
            </ScrollView>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function costLabel(cost: Partial<Resources> | undefined, xp: number | undefined) {
  const parts = cost ? RESOURCES.filter((r) => (cost[r.key] ?? 0) > 0).map((r) => `${cost[r.key]} ${r.label.toLowerCase()}`) : [];
  const text = parts.length ? `Costs ${parts.join(', ')}` : '';
  return xp ? `${text}${text ? '. ' : ''}Gives ${xp} XP` : text;
}

const PLUS = 64;

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6,8,18,0.6)' },
  card: {
    borderRadius: 20,
    borderWidth: 2,
    borderColor: UI.goldLine,
    backgroundColor: '#141A33',
    padding: 2,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 16,
  },
  innerFrame: { borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,226,154,0.28)', overflow: 'hidden', flexShrink: 1 },
  clip: { overflow: 'hidden' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: '#0B1026' },
  fadeStep: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#141A33' },
  art: { position: 'absolute', bottom: 6, alignSelf: 'center' },
  close: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(20,26,51,0.8)',
    borderWidth: 1,
    borderColor: 'rgba(255,226,154,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: UI.text, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  plate: {
    alignSelf: 'center',
    marginTop: -22,
    minWidth: '62%',
    paddingHorizontal: 22,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.ink,
    alignItems: 'center',
  },
  title: {
    color: UI.text,
    fontSize: 22,
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  level: { color: UI.gold, fontSize: 16, fontWeight: '800', marginTop: 2 },
  body: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 12 },
  description: { color: '#D6D9E4', fontSize: 15, lineHeight: 21, textAlign: 'center' },
  costBox: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    flexWrap: 'wrap',
    rowGap: 8,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.35)',
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  costCol: { alignItems: 'center', minWidth: 64, gap: 4 },
  costIcon: { width: 40, height: 40 },
  glyph: { color: UI.gold, fontSize: 30, lineHeight: 40, height: 40 },
  costText: { color: UI.text, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  short: { color: '#FF8A75' },
  yields: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 16,
    backgroundColor: 'rgba(232,178,58,0.14)',
  },
  yieldIcon: { width: 30, height: 30 },
  yieldText: { color: UI.gold, fontSize: 15, fontWeight: '800' },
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
  emblemWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  emblem: {
    width: PLUS,
    height: PLUS,
    borderRadius: 12,
    borderWidth: 3,
    transform: [{ rotate: '45deg' }],
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemInner: { transform: [{ rotate: '-45deg' }], alignItems: 'center', justifyContent: 'center', width: PLUS, height: PLUS },
  emblemPlus: { backgroundColor: 'rgba(92,62,20,0.9)', borderColor: GOLD_LIGHT },
  emblemLock: { backgroundColor: 'rgba(52,54,66,0.92)', borderColor: '#B9B4A6' },
  plusH: { position: 'absolute', width: 30, height: 8, borderRadius: 3, backgroundColor: '#FFF6DC' },
  plusV: { position: 'absolute', width: 8, height: 30, borderRadius: 3, backgroundColor: '#FFF6DC' },
  shackle: {
    width: 20,
    height: 15,
    borderWidth: 4,
    borderBottomWidth: 0,
    borderColor: '#EDE6D3',
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    marginBottom: -1,
  },
  lockBody: { width: 28, height: 20, borderRadius: 4, backgroundColor: '#EDE6D3', alignItems: 'center', justifyContent: 'center' },
  keyhole: { width: 5, height: 8, borderRadius: 2.5, backgroundColor: '#3A3B45' },
});
