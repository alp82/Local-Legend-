// The first steps (docs/tutorial.md), as a slim bar just above the tab bar on every tab: the step
// to do, how, and a Go button to the tab it happens on. A step done shows a tick for a moment
// before the next. Once all five are done, the bar opens into a short "what's next" and goes
// away for good. The ✕ skips the steps. lib/tutorial.ts has the steps; each screen ticks them off
// and points at what to tap.

import { router, usePathname } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Image, type ImageSourcePropType, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { useMapRevealStatus } from '@/hooks/use-map-reveal';
import { askTutorial, finishTutorial, useTutorial } from '@/hooks/use-tutorial';
import { onQueueEvent } from '@/lib/db';
import { celebrate, tap } from '@/lib/feedback';
import { isTrackingWanted } from '@/lib/tracking';
import { currentStep, TUTORIAL_PATHS, TUTORIAL_STEPS, type TutorialStep, WALKING_HINT } from '@/lib/tutorial';

import { DialogCard } from './dialog-card';
import { FONT, RADIUS, UI } from './theme';
import { Button, TEXT, Title } from './ui';

const ICONS: Record<TutorialStep['icon'], ImageSourcePropType> = {
  hammer: require('@/assets/ui/icon-hammer.png'),
  swords: require('@/assets/ui/icon-swords.png'),
  shield: require('@/assets/ui/icon-shield.png'),
  steps: require('@/assets/ui/icon-steps.png'),
  lair: require('@/assets/map/camp-lair.png'),
};

const NEXT: { icon: ImageSourcePropType; text: string }[] = [
  { icon: require('@/assets/ui/icon-steps.png'), text: 'Walk often: new streets pay the most and raise your Ruler level, which opens new buildings.' },
  { icon: require('@/assets/ui/icon-hammer.png'), text: 'Build or upgrade once a day. Each new building opens something new.' },
  { icon: require('@/assets/ui/icon-mist.png'), text: 'Keep soldiers home on Sunday night, when the Mist surges.' },
];

/** How long a finished step's tick stays before the next step. */
const TICK_MS = 2200;

function useTracking() {
  const [tracking, setTracking] = useState(isTrackingWanted);
  useEffect(() => onQueueEvent((e) => e === 'tracking' && setTracking(isTrackingWanted())), []);
  return tracking;
}

/**
 * The bar's words, fading in as they change. Never a LayoutAnimation: it takes hold of whatever
 * else changes in the app at that moment, like a building's screen closing as its step is ticked.
 */
function Appear({ style, children }: { style: StyleProp<ViewStyle>; children: ReactNode }) {
  const [shown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [shown]);
  return (
    <View style={style} accessibilityLiveRegion="polite">
      <Animated.View style={[styles.words, { opacity: shown }]}>{children}</Animated.View>
    </View>
  );
}

export function TutorialBar() {
  const progress = useTutorial();
  const path = usePathname();
  const tracking = useTracking();
  // The map reveal (docs/map-reveal.md) has the map to itself until it's over.
  const revealing = useMapRevealStatus() !== 'done' && path === '/';
  const step = progress.on && !progress.finished ? currentStep(progress.done) : null;
  const allDone = progress.on && !progress.finished && step === null;

  // A step just done: its tick shows a moment before the next step (or the closing words).
  const [ticked, setTicked] = useState<TutorialStep | null>(null);
  const [skipping, setSkipping] = useState(false);
  const shown = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const id = step?.id ?? null;
    const before = shown.current;
    shown.current = id;
    if (before === undefined || before === null || before === id) return;
    const was = TUTORIAL_STEPS.find((s) => s.id === before);
    if (!was || !progress.done.includes(was.id)) return;
    tap();
    setTicked(was);
  }, [step?.id, progress.done]);
  useEffect(() => {
    if (!ticked) return;
    const t = setTimeout(() => setTicked(null), TICK_MS);
    return () => clearTimeout(t);
  }, [ticked]);

  useEffect(() => {
    if (allDone && !ticked) celebrate('deed');
  }, [allDone, ticked]);

  if (!progress.on || progress.finished || revealing) return null;

  if (ticked) {
    return (
      <Appear key={`done-${ticked.id}`} style={[styles.bar, styles.barDone]}>
        <View style={[styles.iconWrap, styles.iconDone]}>
          <Text style={styles.tick}>✓</Text>
        </View>
        <View style={styles.body}>
          <Text style={[TEXT.label, styles.kicker]}>{`STEP ${TUTORIAL_STEPS.indexOf(ticked) + 1} OF ${TUTORIAL_STEPS.length} DONE`}</Text>
          <Text style={styles.title}>{ticked.done}</Text>
        </View>
      </Appear>
    );
  }

  if (allDone) {
    return (
      <View style={[styles.bar, styles.finish]} accessibilityLiveRegion="polite">
        <Text style={[TEXT.label, styles.kicker]}>FIRST STEPS DONE</Text>
        <Title size={22}>Your realm is founded!</Title>
        {NEXT.map((n) => (
          <View key={n.text} style={styles.nextRow}>
            <Image source={n.icon} style={styles.nextIcon} />
            <Text style={styles.nextText}>{n.text}</Text>
          </View>
        ))}
        <Button label="Onward" onPress={finishTutorial} style={styles.finishButton} />
      </View>
    );
  }

  if (!step) return null;
  const here = path === TUTORIAL_PATHS[step.place];
  const walking = step.id === 'walk' && tracking;
  const go = !here ? { label: 'Go', onPress: () => router.navigate(TUTORIAL_PATHS[step.place] as never) } : step.id === 'lair' ? { label: 'Lairs', onPress: () => askTutorial({ place: 'map', what: 'lairs' }) } : null;

  return (
    <View style={styles.bar}>
      <View style={styles.iconWrap}>
        <Image source={ICONS[step.icon]} style={styles.icon} />
      </View>
      <View style={styles.body} accessible accessibilityLabel={`First steps, step ${TUTORIAL_STEPS.indexOf(step) + 1} of ${TUTORIAL_STEPS.length}: ${step.title}. ${walking ? WALKING_HINT : step.hint}`}>
        <Text style={[TEXT.label, styles.kicker]}>{`FIRST STEPS · ${TUTORIAL_STEPS.indexOf(step) + 1} OF ${TUTORIAL_STEPS.length}`}</Text>
        <Text style={styles.title} numberOfLines={1}>
          {step.title}
        </Text>
        <Text style={styles.hint} numberOfLines={2}>
          {walking ? WALKING_HINT : step.hint}
        </Text>
      </View>
      {go && (
        <Pressable accessibilityRole="button" accessibilityLabel={go.label === 'Go' ? `Go to ${step.place}` : 'Show the lairs'} onPress={go.onPress} style={({ pressed }) => [styles.go, pressed && styles.goPressed]}>
          <Text style={styles.goText}>{`${go.label} ›`}</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="Skip the first steps" onPress={() => setSkipping(true)} hitSlop={10} style={styles.close}>
        <Text style={styles.closeText}>✕</Text>
      </Pressable>
      {skipping && (
        <DialogCard
          dialog={{
            tone: 'calm',
            icon: ICONS[step.icon],
            title: 'Skip the first steps?',
            body: 'You can read how to play again from your Ruler’s screen.',
            close: 'Keep going',
            confirm: {
              label: 'Skip them',
              run: () => {
                finishTutorial();
                return null;
              },
            },
          }}
          onClose={() => setSkipping(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  words: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingLeft: 10,
    paddingRight: 26,
    backgroundColor: UI.ink,
    borderTopWidth: 1.5,
    borderTopColor: UI.goldLine,
  },
  barDone: { backgroundColor: '#173A2E' },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: UI.well,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
  },
  iconDone: { backgroundColor: UI.good, borderColor: UI.cream },
  icon: { width: 28, height: 28 },
  tick: { color: UI.night, fontSize: 22, fontWeight: '800' },
  body: { flex: 1, gap: 1 },
  kicker: { fontSize: 10 },
  title: { color: UI.cream, fontFamily: FONT.title, fontSize: 16, fontWeight: '700' },
  hint: { color: UI.muted, fontSize: 12, lineHeight: 16 },
  go: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADIUS.button,
    backgroundColor: UI.action,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
  },
  goPressed: { backgroundColor: UI.actionPressed },
  goText: { color: UI.cream, fontFamily: FONT.title, fontSize: 15, fontWeight: '700' },
  close: { position: 'absolute', top: 4, right: 6, padding: 2 },
  closeText: { color: UI.cream, fontSize: 14, fontWeight: '800' },
  finish: { flexDirection: 'column', alignItems: 'stretch', gap: 8, paddingHorizontal: 16, paddingRight: 16, paddingVertical: 14 },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nextIcon: { width: 24, height: 24 },
  nextText: { flex: 1, color: UI.text, fontSize: 13, lineHeight: 18 },
  finishButton: { marginTop: 4 },
});
