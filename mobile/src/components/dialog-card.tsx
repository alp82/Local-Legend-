// The game's own question and answer card, in place of the phone's alert box: casting a spell,
// trading, raising a beacon (the Kingdom and the map), and the few small questions elsewhere.
// A painting of what it's about (card-scene.tsx), a name plate, what it does, what it costs against
// what the player has, and the button to do it. The card waits while the server answers, then turns
// into the answer: the painting flashes and sparkles when it worked, and the reason when it didn't.

import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { errorText } from '@/lib/errors';
import { tap } from '@/lib/feedback';
import { RESOURCE_IDS } from '@/lib/kingdom';
import type { ResourceId, Resources } from '@/lib/rules.generated';

import { CardScene, type SceneId } from './card-scene';
import { CardFrame, CloseButton, lairStyles, MainButton, NamePlate, PLATE, QuietButton, SectionTitle } from './lair-ui';
import { LOOT } from './loot-art';
import { FONT, UI } from './theme';
import { AppWindow } from './window';

export type DialogTone = 'magic' | 'gold' | 'calm' | 'bad';

export type Dialog = {
  tone: DialogTone;
  /** Where it belongs, in small capitals: "Mage Guild". */
  kicker?: string;
  /** The painting at its top: what it's about. */
  scene: SceneId;
  title: string;
  body?: string;
  /** A list, such as tomorrow's detours. */
  lines?: { resource?: ResourceId; title: string; note?: string }[];
  /** What it takes, against what the player has, and what it gives. */
  cost?: Partial<Resources>;
  balances?: Resources;
  gain?: Partial<Resources>;
  /** One more line under the cost: the tickets left, or why it can't be done now. */
  note?: string;
  noteBad?: boolean;
  /** It worked: the painting flashes and sparkles. */
  done?: boolean;
  /**
   * The thing to do. It returns the card to show next, or null to close. Without one, the card has
   * a single button that closes it.
   */
  confirm?: { label: string; danger?: boolean; disabled?: boolean; run: () => Promise<Dialog | null> | Dialog | null };
  /** The button that closes it. */
  close?: string;
};

const PLATES: Record<DialogTone, string> = { magic: PLATE.magic, gold: PLATE.gold, calm: PLATE.proud, bad: PLATE.danger };
const fmt = new Intl.NumberFormat('en-US');

/** What went wrong, as a card. */
export function failedDialog(e: unknown): Dialog {
  return { tone: 'bad', scene: 'trouble', title: 'That didn’t work', body: errorText(e), close: 'Close' };
}

export function DialogCard({ dialog, onClose }: { dialog: Dialog; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 28, 400);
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
    <AppWindow onClose={close}>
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
            <CardScene
              key={answer ? 'answer' : 'ask'}
              scene={shown.scene}
              kicker={shown.kicker}
              done={shown.done}
              // The goblin is trouble enough.
              bad={shown.tone === 'bad' && shown.scene !== 'trouble'}
              busy={busy}
              width={cardW - 4}
            />
            <NamePlate text={shown.title} color={PLATES[shown.tone]} />
            <View accessibilityLiveRegion="polite">
              {shown.body && <Text style={[lairStyles.blurb, styles.body]}>{shown.body}</Text>}
              {shown.lines && (
                <View style={styles.lines}>
                  {shown.lines.map((l, i) => (
                    <View key={i} style={styles.line}>
                      {l.resource && <Image source={LOOT[l.resource].icon} style={styles.lineIcon} />}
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
            {confirm ? (
              <>
                <MainButton label={confirm.label} onPress={go} busy={busy} disabled={confirm.disabled} danger={confirm.danger} />
                <QuietButton label={shown.close ?? 'Not now'} onPress={close} disabled={busy} />
              </>
            ) : (
              <MainButton label={shown.close ?? 'OK'} onPress={close} disabled={busy} />
            )}
          </ScrollView>
          <CardFrame />
          <CloseButton onPress={close} />
        </Animated.View>
      </View>
    </AppWindow>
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
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: UI.scrim },
  scroll: { paddingBottom: 18 },
  flex: { flex: 1 },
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
  lineIcon: { width: 34, height: 34 },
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
});
