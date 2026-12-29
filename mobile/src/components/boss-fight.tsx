// The fight with a weekend boss, or practice for it: eight strikes, each a ring meeting a target.
// It closes in from outside, opens up from the middle, or both at once; tap when it's on the gold
// circle. A perfect strike does half again the damage, a good one its share, a graze half, a miss
// nothing, and every one that isn't perfect costs units at home, the more the farther off it was.
// Below half its health the boss is furious and the rings come faster (docs/bosses.md).
//
// A tap is timed from the moment the ring starts, not from what's drawn, so a slow phone doesn't
// make it unfair. With a screen reader rings wait for a tap, and every second strike is perfect.
// With Reduce Motion the boss stands still and nothing flashes; the rings still move, as they are
// the game.

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Bosses, Grade } from '@/lib/bossApi';
import { BOSSES, damageOf, gradeOf, isDown, isFurious, moveOf, ringMs, ringPath, unitsLost } from '@/lib/bosses';
import { playSound, strikeFeedback, tap } from '@/lib/feedback';

import { BOSS_ART, BOSS_RATIO } from './boss-art';
import { SHINE } from './celebration';
import { CloseButton, LAIR_NAVY, MainButton, QuietButton } from './lair-ui';
import { FONT, UI } from './theme';
import { AppWindow } from './window';

/** ready: the rules, and a button. between: a breath before the next ring. strike: a ring is on its way. */
type Phase = 'ready' | 'between' | 'strike' | 'falling' | 'sending' | 'failed' | 'practiced';

const TARGET = 96;
/** The breath before the first ring, between two, and as the boss gets furious. */
const FIRST_MS = 1000;
const BETWEEN_MS = 700;
const FURY_MS = 1500;
/** A tap this soon after a ring appears is the last one's, not a strike. */
const TOO_SOON_MS = 140;

const GRADES: Record<Grade, { word: string; color: string; mark: string }> = {
  perfect: { word: 'Perfect!', color: '#FFD84D', mark: '★' },
  good: { word: 'Hit!', color: '#FFFFFF', mark: '✓' },
  graze: { word: 'Grazed it', color: '#FFB566', mark: '–' },
  miss: { word: 'Missed', color: '#FF8A75', mark: '✕' },
};
/** The ring from outside, and the one from the middle. */
const RING_COLOR = { out: '#FFFFFF', in: '#8FE4FF' };
const units = (n: number) => `${n} unit${n === 1 ? '' : 's'}`;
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
  const { attack, health, atRisk, rules } = bosses;

  const [phase, setPhase] = useState<Phase>('ready');
  const [strikes, setStrikes] = useState<Grade[]>([]);
  /** The ring on its way: which strike it is, or null between two. */
  const [turn, setTurn] = useState<number | null>(null);
  /** Which way the latest strike was off. */
  const [off, setOff] = useState<'early' | 'late' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [still, setStill] = useState(false);
  const [reader, setReader] = useState(false);
  /** When the ring on its way started. */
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
  const artW = Math.min(width, 460, (height - insets.top - insets.bottom - 330) * BOSS_RATIO);
  const artH = artW / BOSS_RATIO;
  const last = strikes.length - 1;
  const damage = damageOf(strikes, attack, health, rules);
  const left = Math.max(0, Math.round(health - damage));
  const won = isDown(damage, health);
  const furious = isFurious(damage, health) && !won;
  const move = moveOf(info, turn ?? Math.max(0, last), furious);
  const lasts = ringMs(info, move);
  const rings = move.from === 'both' ? (['out', 'in'] as const) : [move.from ?? 'out'];
  const lost = unitsLost(strikes, atRisk, rules);
  const lostNow = lost - unitsLost(strikes.slice(0, -1), atRisk, rules);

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
    setOff(null);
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

  function bump(value: Animated.Value, duration: number) {
    value.setValue(0);
    Animated.timing(value, { toValue: 1, duration, easing: Easing.out(Easing.quad), ...native }).start();
  }

  function onTap() {
    if (phase !== 'strike' || turn === null) return;
    const ms = clock() - started.current;
    if (ms < TOO_SOON_MS) return;
    if (reader) strike(turn % 2 === 0 ? 'perfect' : 'good', null);
    else strike(gradeOf(info, move, ms), ms < move.ms ? 'early' : 'late');
  }

  function strike(grade: Grade, side: 'early' | 'late' | null) {
    if (turn === null) return;
    const all = [...strikes, grade];
    const done = damageOf(all, attack, health, rules);
    const down = isDown(done, health);
    const enraged = !down && !furious && isFurious(done, health);
    setStrikes(all);
    setOff(side);
    setTurn(null);
    strikeFeedback(grade);
    bump(pop, 800);
    Animated.timing(hurt, { toValue: Math.min(1, done / health), duration: 350, easing: Easing.out(Easing.cubic), ...native }).start();
    if (!still) {
      bump(grade === 'miss' ? lunge : flinch, grade === 'miss' ? 420 : 380);
      if (grade === 'perfect' || grade === 'miss') bump(flash, 320);
    }
    if (!down && all.length < rules.strikes) {
      setPhase('between');
      if (enraged)
        later(500, () => {
          playSound('bossRoar');
          if (!still) bump(lunge, 600);
        });
      later(enraged ? FURY_MS : BETWEEN_MS, () => next(all.length));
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

  // The ring starts once it's on screen, and what isn't struck by the end of it is missed.
  const missed = useEffectEvent(() => strike('miss', 'late'));
  useEffect(() => {
    if (turn === null) return;
    ring.setValue(0);
    started.current = clock();
    const anim = Animated.timing(ring, { toValue: 1, duration: lasts, easing: Easing.linear, ...native });
    anim.start();
    const t = reader ? null : setTimeout(() => missed(), lasts + 20);
    return () => {
      anim.stop();
      if (t) clearTimeout(t);
    };
  }, [turn, lasts, ring, reader]);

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
              {rings.map((from) => (
                <Animated.View
                  key={from}
                  style={[
                    styles.ring,
                    { borderColor: RING_COLOR[from] },
                    from === 'in' && styles.ringIn,
                    {
                      opacity: ring.interpolate({ inputRange: [0, 0.12, move.ms / lasts, 1], outputRange: [0, 1, 1, 0.15] }),
                      transform: [{ scale: ring.interpolate(ringPath(info, move, from)) }],
                    },
                  ]}
                />
              ))}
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
                {latest !== 'perfect' && off && <Text style={styles.hitOff}>{latest === 'miss' ? `Too ${off}` : `A little ${off}`}</Text>}
                {latest !== 'miss' && <Text style={[styles.hitDamage, { color: GRADES[latest].color }]}>{`−${fmt.format(Math.round(damageOf([latest], attack, health, rules)))}`}</Text>}
                {!practice && lostNow > 0 && <Text style={styles.hitLost}>{`You lost ${units(lostNow)}`}</Text>}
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

        {!practice && atRisk > 0 && phase !== 'ready' && (
          <Text style={[styles.lost, lost > 0 && styles.lostSome]}>{lost > 0 ? `${units(lost)} lost` : 'No units lost'}</Text>
        )}

        <View style={styles.foot}>
          {phase === 'ready' && (
            <>
              <Text style={styles.lead}>{info.fights}</Text>
              <Text style={styles.line}>Tap when the ring is right on the gold circle. Some close in from outside, some open up from the middle.</Text>
              <Text style={styles.line}>
                {practice
                  ? 'Practice costs nothing.'
                  : atRisk > 0
                    ? 'Every strike that isn’t perfect costs you units. The farther off, the more.'
                    : 'Only perfect strikes do full damage.'}
              </Text>
              <MainButton label={practice ? 'Start practice' : 'Start'} onPress={begin} />
              <QuietButton label="Not now" onPress={onClose} />
            </>
          )}
          {fighting &&
            (furious ? (
              <Text style={styles.furious} accessibilityLiveRegion="polite">
                It’s furious! Faster now.
              </Text>
            ) : (
              <Text style={styles.line}>Tap when the ring is on the gold circle</Text>
            ))}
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
                  : (['perfect', 'good', 'graze', 'miss'] as const)
                      .map((g) => [strikes.filter((s) => s === g).length, g === 'graze' ? 'grazed' : g === 'miss' ? 'missed' : g] as const)
                      .filter(([n]) => n > 0)
                      .map(([n, word]) => `${n} ${word}`)
                      .join(', ')}
              </Text>
              {lost > 0 && <Text style={styles.line}>{`In the real fight that costs ${units(lost)}.`}</Text>}
              <MainButton label="Again" onPress={begin} />
              <QuietButton label="Done" onPress={onClose} />
            </>
          )}
        </View>

        {fighting && furious && <Animated.View pointerEvents="none" style={[styles.fury, { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }]} />}
        {/* The whole screen is the button while the rings come; it comes and goes as one, so no tap is lost. */}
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
  ring: { position: 'absolute', width: TARGET, height: TARGET, borderRadius: TARGET / 2, borderWidth: 4 },
  ringIn: { backgroundColor: 'rgba(143,228,255,0.18)' },
  /** Red light from the edges of the screen. */
  fury: { ...StyleSheet.absoluteFill, boxShadow: 'inset 0px 0px 80px 10px rgba(217,64,42,0.6)' },
  spark: { position: 'absolute', width: TARGET, height: TARGET },
  hit: { position: 'absolute', width: 180, alignItems: 'center' },
  hitWord: { fontFamily: FONT.title, fontSize: 22, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  hitOff: { color: UI.cream, fontSize: 14, fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  hitLost: { color: '#FF8A75', fontSize: 16, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  hitDamage: { fontFamily: FONT.title, fontSize: 34, fontWeight: '900', lineHeight: 38, textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },

  slots: { flexDirection: 'row', gap: 8, marginTop: 4 },
  slot: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: UI.lineSoft, backgroundColor: 'rgba(6,18,34,0.7)', alignItems: 'center', justifyContent: 'center' },
  slotNow: { borderColor: UI.goldText, backgroundColor: 'rgba(232,178,58,0.18)' },
  slotMark: { fontSize: 15, fontWeight: '900' },
  lost: { color: UI.muted, fontSize: 14, fontWeight: '700', marginTop: 10 },
  lostSome: { color: '#FF8A75' },

  foot: { flex: 1, width: '100%', maxWidth: 430, justifyContent: 'center' },
  lead: { color: UI.cream, fontFamily: FONT.title, fontSize: 20, fontWeight: '700', textAlign: 'center', paddingHorizontal: 24 },
  furious: { color: '#FF8A75', fontFamily: FONT.title, fontSize: 20, fontWeight: '800', textAlign: 'center', paddingHorizontal: 24 },
  line: { color: UI.text, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 6, paddingHorizontal: 24 },
});
