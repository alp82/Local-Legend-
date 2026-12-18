// The game's own question and answer card, in place of the phone's alert box: casting a spell,
// trading, raising a beacon (the Kingdom and the map), and the few small questions elsewhere.
// A glowing medallion with what it's about, a name plate, what it does, what it costs against what
// the player has, and the button to do it. The card waits while the server answers, then turns
// into the answer: light bursts round the medallion when it worked, and the reason when it didn't.
//
// On iOS a modal opens over another only from inside it: from a building's screen, render this in
// the screen's `overlay`.

import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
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

import { tap } from '@/lib/feedback';
import { RESOURCE_IDS } from '@/lib/kingdom';
import type { Resources } from '@/lib/rules.generated';

import { LOOT } from './cache-card';
import { SHINE } from './celebration';
import { CardFrame, CloseButton, lairStyles, NamePlate, SectionTitle } from './lair-ui';
import { FONT, UI } from './theme';

export type DialogTone = 'magic' | 'gold' | 'calm' | 'bad';

export type Dialog = {
  tone: DialogTone;
  /** Where it belongs, in small capitals: "Mage Guild". */
  kicker?: string;
  /** The medallion: an emoji, or a picture. */
  glyph?: string;
  icon?: ImageSourcePropType;
  title: string;
  body?: string;
  /** A list, such as tomorrow's detours. */
  lines?: { glyph?: string; title: string; note?: string }[];
  /** What it takes, against what the player has, and what it gives. */
  cost?: Partial<Resources>;
  balances?: Resources;
  gain?: Partial<Resources>;
  /** One more line under the cost: the tickets left, or why it can't be done now. */
  note?: string;
  noteBad?: boolean;
  /** It worked: light bursts round the medallion. */
  done?: boolean;
  /**
   * The thing to do. It returns the card to show next, or null to close. Without one, the card has
   * a single button that closes it.
   */
  confirm?: { label: string; danger?: boolean; disabled?: boolean; run: () => Promise<Dialog | null> | Dialog | null };
  /** The button that closes it. */
  close?: string;
};

const TONES: Record<DialogTone, { plate: string; disc: string; rim: string; sky: string }> = {
  magic: { plate: '#46308C', disc: '#2E1E66', rim: '#B79BF2', sky: '#1C1548' },
  gold: { plate: '#7A5314', disc: '#4A3410', rim: '#E8C46A', sky: '#2B2310' },
  calm: { plate: '#1F4E8C', disc: '#17365E', rim: '#9CC4F2', sky: '#122A47' },
  bad: { plate: '#6A1E28', disc: '#45151C', rim: '#FF9C8A', sky: '#2C141C' },
};
const HEADER_H = 148;
const MEDAL = 96;
const fmt = new Intl.NumberFormat('en-US');

/** What went wrong, as a card. */
export function failedDialog(e: unknown): Dialog {
  return { tone: 'bad', glyph: '⚠️', title: 'Not this time', body: e instanceof Error ? e.message : String(e), close: 'Close' };
}

export function DialogCard({ dialog, onClose }: { dialog: Dialog; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 28, 380);
  const [answer, setAnswer] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [card] = useState(() => new Animated.Value(0));
  const shown = answer ?? dialog;
  const { confirm } = shown;

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) card.setValue(1);
        else Animated.spring(card, { toValue: 1, friction: 8, tension: 80, useNativeDriver: true }).start();
      });
    return () => {
      cancelled = true;
    };
  }, [card]);

  async function go() {
    if (!confirm) return;
    tap();
    setBusy(true);
    const next = await Promise.resolve()
      .then(() => confirm.run())
      .catch(failedDialog);
    setBusy(false);
    if (next) setAnswer(next);
    else onClose();
  }

  // While the server answers, the card stays to show what came of it.
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.scrim} accessibilityRole="button" accessibilityLabel="Close" onPress={close} />
        <Animated.View
          accessibilityViewIsModal
          style={[
            lairStyles.card,
            { width: cardW, maxHeight: height - 60 },
            { opacity: card, transform: [{ scale: card.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }] },
          ]}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
            <Medallion key={answer ? 'answer' : 'ask'} dialog={shown} width={cardW - 4} busy={busy} />
            <NamePlate text={shown.title} color={TONES[shown.tone].plate} />
            <View accessibilityLiveRegion="polite">
              {shown.body && <Text style={[lairStyles.blurb, styles.body]}>{shown.body}</Text>}
              {shown.lines && (
                <View style={styles.lines}>
                  {shown.lines.map((l, i) => (
                    <View key={i} style={styles.line}>
                      {l.glyph && <Text style={styles.lineGlyph}>{l.glyph}</Text>}
                      <View style={styles.flex}>
                        <Text style={styles.lineTitle}>{l.title}</Text>
                        {l.note && <Text style={styles.lineNote}>{l.note}</Text>}
                      </View>
                    </View>
                  ))}
                </View>
              )}
              {shown.cost && <Amounts title={shown.gain ? 'YOU GIVE' : 'IT COSTS'} amounts={shown.cost} balances={shown.balances} />}
              {shown.gain && <Amounts title={shown.done ? 'YOU GOT' : 'YOU GET'} amounts={shown.gain} plus />}
              {shown.note && <Text style={[styles.note, shown.noteBad && styles.noteBad]}>{shown.note}</Text>}
            </View>
            {confirm && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: busy || !!confirm.disabled, busy }}
                disabled={busy || confirm.disabled}
                onPress={go}
                style={({ pressed }) => [
                  lairStyles.button,
                  confirm.danger && styles.danger,
                  confirm.disabled && lairStyles.buttonOff,
                  pressed && !confirm.danger && lairStyles.buttonPressed,
                ]}>
                {busy ? (
                  <ActivityIndicator color={UI.cream} />
                ) : (
                  <Text style={[lairStyles.buttonText, confirm.disabled && lairStyles.buttonTextOff]}>{confirm.label}</Text>
                )}
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={close}
              style={({ pressed }) => [confirm ? styles.later : lairStyles.button, pressed && (confirm ? styles.pressed : lairStyles.buttonPressed)]}>
              <Text style={confirm ? styles.laterText : lairStyles.buttonText}>{shown.close ?? (confirm ? 'Not now' : 'Very well')}</Text>
            </Pressable>
          </ScrollView>
          <CardFrame />
          <CloseButton onPress={close} />
        </Animated.View>
      </View>
    </Modal>
  );
}

/** What it's about, on a glowing disc with light turning slowly behind it. */
function Medallion({ dialog, width, busy }: { dialog: Dialog; width: number; busy: boolean }) {
  const tone = TONES[dialog.tone];
  const [land] = useState(() => new Animated.Value(0));
  const [flash] = useState(() => new Animated.Value(0));
  const [spin] = useState(() => new Animated.Value(0));
  const [breathe] = useState(() => new Animated.Value(0.5));
  const done = !!dialog.done;

  useEffect(() => {
    let cancelled = false;
    const native = { useNativeDriver: true };
    const loops: Animated.CompositeAnimation[] = [];
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          land.setValue(1);
          return;
        }
        Animated.spring(land, { toValue: 1, friction: 5, tension: 70, ...native }).start();
        if (done) Animated.timing(flash, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), ...native }).start();
        loops.push(
          Animated.loop(Animated.timing(spin, { toValue: 1, duration: 18000, easing: Easing.linear, ...native })),
          Animated.loop(
            Animated.sequence([
              Animated.timing(breathe, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), ...native }),
              Animated.timing(breathe, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.sin), ...native }),
            ]),
          ),
        );
        for (const l of loops) l.start();
      });
    return () => {
      cancelled = true;
      for (const l of loops) l.stop();
    };
  }, [done, land, flash, spin, breathe]);

  const x = width / 2;
  const y = HEADER_H / 2 - 4;
  const at = (size: number) => ({ position: 'absolute' as const, width: size, height: size, left: x - size / 2, top: y - size / 2 });
  return (
    <View style={[styles.header, { backgroundColor: tone.sky }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.Image
        source={SHINE.rays}
        style={[at(280), { opacity: done ? 0.85 : 0.4, transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}
      />
      <Animated.Image
        source={SHINE.glow}
        style={[
          at(190),
          {
            opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: busy ? [0.5, 1] : [0.35, 0.75] }),
            transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.12] }) }],
          },
        ]}
      />
      <Animated.View
        style={[
          at(MEDAL),
          styles.disc,
          { backgroundColor: tone.disc, borderColor: tone.rim },
          { transform: [{ scale: land.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }] },
        ]}>
        <View style={[styles.discRing, { borderColor: tone.rim }]} />
        {dialog.icon ? <Image source={dialog.icon} style={styles.icon} resizeMode="contain" /> : <Text style={styles.glyph}>{dialog.glyph}</Text>}
      </Animated.View>
      {done && (
        <Animated.Image
          source={SHINE.glow}
          style={[
            at(200),
            {
              opacity: flash.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
              transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.6] }) }],
            },
          ]}
        />
      )}
      {dialog.kicker && <Text style={styles.kicker}>{dialog.kicker.toUpperCase()}</Text>}
    </View>
  );
}

function Amounts({ title, amounts, balances, plus }: { title: string; amounts: Partial<Resources>; balances?: Resources; plus?: boolean }) {
  const ids = RESOURCE_IDS.filter((r) => (amounts[r] ?? 0) > 0);
  return (
    <>
      <SectionTitle text={title} />
      <View style={styles.amounts}>
        {ids.map((r) => {
          const amount = amounts[r] ?? 0;
          const have = balances?.[r];
          const short = have !== undefined && have < amount;
          const name = LOOT[r].label.toLowerCase();
          return (
            <View
              key={r}
              style={[styles.amount, short && styles.amountShort]}
              accessible
              accessibilityLabel={`${fmt.format(amount)} ${name}${have !== undefined ? `; you have ${fmt.format(Math.floor(have))}` : ''}`}>
              <Image source={LOOT[r].icon} style={styles.amountIcon} />
              <View>
                <Text style={[styles.amountText, short && styles.short]}>{`${plus ? '+' : ''}${fmt.format(amount)}`}</Text>
                {have !== undefined && <Text style={[styles.have, short && styles.short]}>{`you have ${fmt.format(Math.floor(have))}`}</Text>}
              </View>
            </View>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(2,7,16,0.8)' },
  scroll: { paddingBottom: 18 },
  flex: { flex: 1 },
  header: { height: HEADER_H, overflow: 'hidden' },
  kicker: { position: 'absolute', left: 18, top: 16, color: UI.goldText, fontSize: 11, fontWeight: '800', letterSpacing: 1.6 },
  disc: { borderRadius: MEDAL / 2, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  discRing: { position: 'absolute', left: 5, right: 5, top: 5, bottom: 5, borderRadius: MEDAL / 2, borderWidth: 1, opacity: 0.5 },
  glyph: { fontSize: 46 },
  icon: { width: 60, height: 60 },
  body: { marginTop: 12 },
  lines: { marginTop: 12, marginHorizontal: 16, gap: 6 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: 'rgba(6,18,34,0.7)',
  },
  lineGlyph: { fontSize: 22 },
  lineTitle: { color: UI.cream, fontFamily: FONT.title, fontSize: 15, fontWeight: '700' },
  lineNote: { color: UI.muted, fontSize: 13, marginTop: 1 },
  amounts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 10, paddingHorizontal: 14 },
  amount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 8,
    paddingRight: 14,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(6,18,34,0.85)',
  },
  amountShort: { borderColor: UI.bad },
  amountIcon: { width: 38, height: 38 },
  amountText: { color: UI.cream, fontFamily: FONT.title, fontSize: 21, fontWeight: '800', fontVariant: ['tabular-nums'] },
  have: { color: UI.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  short: { color: UI.bad },
  note: { color: UI.goldText, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 12, paddingHorizontal: 20 },
  noteBad: { color: UI.bad },
  danger: { backgroundColor: UI.ember },
  later: { alignSelf: 'center', marginTop: 6, minHeight: 44, paddingHorizontal: 24, justifyContent: 'center' },
  laterText: { color: UI.muted, fontFamily: FONT.title, fontSize: 17, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
