// The fight with a weekend boss, or practice for it: five strikes, each a ring closing on a target.
// Tap when they meet. A perfect strike does half again the damage, a good one its share, a missed
// one half. The boss flinches, lunges, and falls when its health is gone (docs/bosses.md).
//
// A tap is timed from the moment the ring starts, not from what's drawn, so a slow phone doesn't
// make it unfair. With a screen reader every tap is a good strike. With Reduce Motion the boss
// stands still and nothing flashes; the rings still close, as they are the game.

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Bosses, Grade } from '@/lib/bossApi';
import { BOSSES, damageOf, gradeOf, ringMs, ringPath } from '@/lib/bosses';
import { playSound, strikeFeedback, tap } from '@/lib/feedback';

import { BOSS_ART, BOSS_RATIO } from './boss-art';
import { SHINE } from './celebration';
import { CloseButton, LAIR_NAVY, MainButton, QuietButton } from './lair-ui';
import { FONT, UI } from './theme';
import { AppWindow } from './window';

/** ready: the rules, and a button. between: a breath before the next ring. strike: a ring is closing. */
type Phase = 'ready' | 'between' | 'strike' | 'falling' | 'sending' | 'failed' | 'practiced';

const TARGET = 96;
/** The breath before the first ring, and between two. */
const FIRST_MS = 1000;
const BETWEEN_MS = 750;
/** A tap this soon after a ring appears is the last one's, not a strike. */
const TOO_SOON_MS = 140;

const GRADES: Record<Grade, { word: string; color: string; mark: string }> = {
  perfect: { word: 'Perfect!', color: '#FFD84D', mark: '★' },
  good: { word: 'Hit!', color: '#FFFFFF', mark: '✓' },
  miss: { word: 'Missed', color: '#FF8A75', mark: '✕' },
};
const clock = () => globalThis.performance?.now() ?? Date.now();
const useValue = (start = 0) => useState(() => new Animated.Value(start))[0];
const native = { useNativeDriver: true };
const fmt = new Intl.NumberFormat('en-US');

export function BossFight({
  bosses,
  practice,
  onFinish,
  onClose,
}: {
  bosses: Bosses;
  practice?: boolean;
  /** Sends the fight; resolves with what went wrong, or null once it's settled. */
  onFinish: (strikes: Grade[]) => Promise<string | null>;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const info = BOSSES[bosses.boss];
  const { attack, health, rules } = bosses;

  const [phase, setPhase] = useState<Phase>('ready');
  const [strikes, setStrikes] = useState<Grade[]>([]);
  /** The ring that's closing: which strike it is, or null between two. */
  const [turn, setTurn] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [still, setStill] = useState(false);
  const [reader, setReader] = useState(false);
  /** When the ring that's closing started. */
  const started = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const ring = useValue();
  const breathe = useValue();
  const flinch = useValue();
  const lunge = useValue();
  const pop = useValue();
  const flash = useValue();
  const fall = useValue();
  const hurt = useValue();

  // As wide as the screen, unless it's so short that the rest wouldn't fit under it.
  const artW = Math.min(width, 460, (height - insets.top - insets.bottom - 300) * BOSS_RATIO);
  const artH = artW / BOSS_RATIO;
  const last = strikes.length - 1;
  const move = info.moves[turn ?? Math.max(0, last)] ?? info.moves[0];
  const path = ringPath(info, move);
  const damage = damageOf(strikes, attack, rules);
  const left = Math.max(0, Math.round(health - damage));
  const won = damage >= health;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => {});
    AccessibilityInfo.isScreenReaderEnabled().then(setReader, () => {});
    const waiting = timers.current;
    return () => waiting.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    if (still) return;
    const half = (toValue: number) => Animated.timing(breathe, { toValue, duration: 1500, easing: Easing.inOut(Easing.sin), ...native });
    const loop = Animated.loop(Animated.sequence([half(1), half(0)]));
    loop.start();
    return () => loop.stop();
  }, [still, breathe]);

  function later(ms: number, run: () => void) {
    const t = setTimeout(() => {
      timers.current.delete(t);
      run();
    }, ms);
    timers.current.add(t);
  }

  function begin() {
    tap();
    playSound('bossRoar');
    setStrikes([]);
    fall.setValue(0);
    hurt.setValue(0);
    if (!still) bump(lunge, 420);
    setPhase('between');
    later(FIRST_MS, () => next(0));
  }

  function next(i: number) {
    setTurn(i);
    setPhase('strike');
  }

  // The ring starts once it's on screen, and what isn't struck by the end of it is missed.
  const missed = useEffectEvent(() => strike('miss'));
  useEffect(() => {
    if (turn === null) return;
    const ms = ringMs(info, info.moves[turn]);
    ring.setValue(0);
    started.current = clock();
    const anim = Animated.timing(ring, { toValue: 1, duration: ms, easing: Easing.linear, ...native });
    anim.start();
    const t = reader ? null : setTimeout(() => missed(), ms + 20);
    return () => {
      anim.stop();
      if (t) clearTimeout(t);
    };
  }, [turn, info, ring, reader]);

  function bump(value: Animated.Value, duration: number) {
    value.setValue(0);
    Animated.timing(value, { toValue: 1, duration, easing: Easing.out(Easing.quad), ...native }).start();
  }

  function onTap() {
    if (phase !== 'strike' || turn === null) return;
    const ms = clock() - started.current;
    if (ms < TOO_SOON_MS) return;
    strike(reader ? 'good' : gradeOf(info, info.moves[turn], ms));
  }

  function strike(grade: Grade) {
    if (turn === null) return;
    const all = [...strikes, grade];
    const done = damageOf(all, attack, rules);
    const down = done >= health;
    setStrikes(all);
    setTurn(null);
    strikeFeedback(grade);
    bump(pop, 800);
    Animated.timing(hurt, { toValue: Math.min(1, done / health), duration: 350, easing: Easing.out(Easing.cubic), ...native }).start();
    if (!still) {
      bump(grade === 'miss' ? lunge : flinch, grade === 'miss' ? 420 : 380);
      if (grade !== 'good') bump(flash, 320);
    }
    if (!down && all.length < rules.strikes) {
      setPhase('between');
      later(BETWEEN_MS, () => next(all.length));
      return;
    }
    setPhase('falling');
    if (down) later(350, () => Animated.timing(fall, { toValue: 1, duration: still ? 1 : 1100, easing: Easing.in(Easing.quad), ...native }).start());
    else if (!still) later(500, () => bump(lunge, 600));
    later(down ? 1500 : 1100, () => void send(all));
  }

  async function send(all: Grade[]) {
    if (practice) return setPhase('practiced');
    setPhase('sending');
    const why = await onFinish(all);
    if (why) {
      setError(why);
      setPhase('failed');
    }
  }

  const fighting = phase === 'between' || phase === 'strike';
  const at = { left: move.x * artW - TARGET / 2, top: move.y * artH - TARGET / 2 };
  const latest = last >= 0 && phase !== 'ready' ? strikes[last] : null;
  const flashColor = latest === 'miss' ? UI.ember : '#FFF3C4';
  // Leaving in the middle of the weekend's one fight would be a free second try.
  const canLeave = practice || phase === 'ready' || phase === 'failed';

  return (
    <AppWindow onClose={() => canLeave && onClose()} animation="fade">
      <View style={styles.root}>
        <View style={{ height: insets.top + 12 }} />
        <View style={styles.head}>
          <Text style={styles.name} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
            {info.name}
          </Text>
          <View style={styles.track} accessible accessibilityLabel={`Its health: ${fmt.format(left)} of ${fmt.format(health)}`}>
            <Animated.View style={[styles.health, { transform: [{ scaleX: hurt.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }] }]} />
            <Text style={styles.healthText}>{`${fmt.format(left)} / ${fmt.format(health)}`}</Text>
          </View>
        </View>

        <View style={{ width: artW, height: artH, marginTop: 6 }}>
          <Animated.Image
            source={BOSS_ART[bosses.boss]}
            accessibilityIgnoresInvertColors
            style={{
              width: artW,
              height: artH,
              opacity: fall.interpolate({ inputRange: [0, 1], outputRange: [1, 0.12] }),
              transform: [
                { translateX: flinch.interpolate({ inputRange: [0, 0.15, 0.35, 0.55, 0.75, 1], outputRange: [0, 14, -11, 7, -4, 0] }) },
                { translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [0, artH * 0.16] }) },
                { scale: Animated.multiply(breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] }), lunge.interpolate({ inputRange: [0, 0.3, 1], outputRange: [1, 1.16, 1] })) },
                { rotate: fall.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '7deg'] }) },
              ],
            }}
          />

          {turn !== null && (
            <View style={[styles.target, at]} pointerEvents="none">
              <View style={styles.targetRing} />
              <Animated.View
                style={[
                  styles.ring,
                  {
                    opacity: ring.interpolate({ inputRange: [0, 0.12, move.ms / ringMs(info, move), 1], outputRange: [0, 1, 1, 0.15] }),
                    transform: [{ scale: ring.interpolate({ inputRange: path.inputRange, outputRange: path.outputRange }) }],
                  },
                ]}
              />
            </View>
          )}

          {latest && turn === null && (
            <View style={[styles.target, at]} pointerEvents="none">
              {latest !== 'miss' && (
                <Animated.Image
                  source={latest === 'perfect' ? SHINE.sparkle : SHINE.glow}
                  style={[
                    styles.spark,
                    {
                      opacity: pop.interpolate({ inputRange: [0, 0.1, 0.7], outputRange: [0, 1, 0], extrapolate: 'clamp' }),
                      transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.5, latest === 'perfect' ? 2.6 : 1.8] }) }],
                    },
                  ]}
                />
              )}
              <Animated.View
                style={[
                  styles.hit,
                  {
                    opacity: pop.interpolate({ inputRange: [0, 0.1, 0.75, 1], outputRange: [0, 1, 1, 0] }),
                    transform: [
                      { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [0, -46] }) },
                      { scale: pop.interpolate({ inputRange: [0, 0.18, 0.35], outputRange: [0.6, 1.2, 1], extrapolate: 'clamp' }) },
                    ],
                  },
                ]}>
                <Text style={[styles.hitWord, { color: GRADES[latest].color }]} accessibilityLiveRegion="assertive">
                  {GRADES[latest].word}
                </Text>
                <Text style={[styles.hitDamage, { color: GRADES[latest].color }]}>{`−${Math.round(damageOf([latest], attack, rules))}`}</Text>
              </Animated.View>
            </View>
          )}
        </View>

        <View style={styles.slots} accessible accessibilityLabel={`${strikes.length} of ${rules.strikes} strikes`}>
          {Array.from({ length: rules.strikes }, (_, i) => {
            const s = phase === 'ready' ? undefined : strikes[i];
            return (
              <View key={i} style={[styles.slot, turn === i && styles.slotNow, s && { borderColor: GRADES[s].color }]}>
                {s && <Text style={[styles.slotMark, { color: GRADES[s].color }]}>{GRADES[s].mark}</Text>}
              </View>
            );
          })}
        </View>

        <View style={styles.foot}>
          {phase === 'ready' && (
            <>
              <Text style={styles.lead}>{info.fights}</Text>
              <Text style={styles.line}>Tap anywhere when the ring meets the circle.</Text>
              <MainButton label={practice ? 'Start practice' : 'Start'} onPress={begin} />
              <QuietButton label="Not now" onPress={onClose} />
            </>
          )}
          {fighting && <Text style={styles.line}>Tap when the ring meets the circle</Text>}
          {phase === 'falling' && <Text style={styles.lead}>{won ? 'It’s going down!' : 'It’s still standing…'}</Text>}
          {phase === 'sending' && <MainButton label="" busy onPress={() => {}} />}
          {phase === 'failed' && (
            <>
              <Text style={styles.line}>{`Your fight wasn’t saved yet. ${error}`}</Text>
              <MainButton label="Try again" onPress={() => void send(strikes)} />
            </>
          )}
          {phase === 'practiced' && (
            <>
              <Text style={styles.lead}>{won ? 'You’d have beaten it!' : `You did ${fmt.format(Math.round(damage))} of its ${fmt.format(health)}.`}</Text>
              <Text style={styles.line}>
                {strikes.every((s) => s === 'perfect') && won
                  ? 'And with perfect strikes only: that’s half again as much loot.'
                  : `${strikes.filter((s) => s === 'perfect').length} perfect, ${strikes.filter((s) => s === 'good').length} good, ${strikes.filter((s) => s === 'miss').length} missed`}
              </Text>
              <MainButton label="Again" onPress={begin} />
              <QuietButton label="Done" onPress={onClose} />
            </>
          )}
        </View>

        {/* The whole screen is the button while the rings close; it comes and goes as one, so no tap is lost. */}
        {fighting && <Pressable style={StyleSheet.absoluteFill} onPressIn={onTap} accessibilityRole="button" accessibilityLabel="Strike" />}
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: flashColor, opacity: flash.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 0.28, 0] }) }]}
        />
        {practice && <CloseButton onPress={onClose} style={{ top: insets.top + 8, right: 12 }} />}
      </View>
    </AppWindow>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', backgroundColor: LAIR_NAVY },
  head: { width: '100%', maxWidth: 460, paddingHorizontal: 64, alignItems: 'center', gap: 8 },
  name: { color: UI.cream, fontFamily: FONT.title, fontSize: 26, fontWeight: '800' },
  track: {
    alignSelf: 'stretch',
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: UI.goldLine,
    backgroundColor: '#2A0D12',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  health: { ...StyleSheet.absoluteFill, backgroundColor: '#C2352E', transformOrigin: 'left center' },
  healthText: { color: UI.cream, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'], textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },

  target: { position: 'absolute', width: TARGET, height: TARGET, alignItems: 'center', justifyContent: 'center' },
  targetRing: {
    position: 'absolute',
    width: TARGET,
    height: TARGET,
    borderRadius: TARGET / 2,
    borderWidth: 4,
    borderColor: UI.gold,
    backgroundColor: 'rgba(232,178,58,0.2)',
  },
  ring: { position: 'absolute', width: TARGET, height: TARGET, borderRadius: TARGET / 2, borderWidth: 4, borderColor: '#FFFFFF' },
  spark: { position: 'absolute', width: TARGET, height: TARGET },
  hit: { position: 'absolute', width: 180, alignItems: 'center' },
  hitWord: { fontFamily: FONT.title, fontSize: 22, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  hitDamage: { fontFamily: FONT.title, fontSize: 34, fontWeight: '900', lineHeight: 38, textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },

  slots: { flexDirection: 'row', gap: 12, marginTop: 4 },
  slot: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: UI.lineSoft, backgroundColor: 'rgba(6,18,34,0.7)', alignItems: 'center', justifyContent: 'center' },
  slotNow: { borderColor: UI.goldText, backgroundColor: 'rgba(232,178,58,0.18)' },
  slotMark: { fontSize: 17, fontWeight: '900' },

  foot: { flex: 1, width: '100%', maxWidth: 430, justifyContent: 'center' },
  lead: { color: UI.cream, fontFamily: FONT.title, fontSize: 20, fontWeight: '700', textAlign: 'center', paddingHorizontal: 24 },
  line: { color: UI.text, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 6, paddingHorizontal: 24 },
});
