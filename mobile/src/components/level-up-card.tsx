// "Level 11!": the card that congratulates the player on a new Ruler level, once
// (hooks/use-level-ups.ts). Their hero before the castle, the level bursting onto the shield in its
// laurels, and what the level opens, or the next thing to walk for when it opens nothing.

import { Animated, Image, StyleSheet, Text, View } from 'react-native';

import { celebrate } from '@/lib/feedback';
import { rulerTitle } from '@/lib/heroes';
import { nextUnlocks, type UnlockItem, unlockLadder } from '@/lib/ruler';
import type { Ruler } from '@/lib/rulerApi';

import { Burst, Celebration, type Moment, Pop, Rays, Rise } from './celebration';
import { HERO_ART } from './hero-art';
import { LAIR_NAVY, lairStyles, PLATE, SectionTitle } from './lair-ui';
import { FONT, UI } from './theme';
import { unlockArt } from './unlock-art';

const SHIELD = require('@/assets/ui/level-shield.png');
const LAUREL = require('@/assets/ui/laurel.png');
/** The banner's shape (scripts/cut-ui-assets.mjs), and how much of its width the card shows in height. */
const BANNER_RATIO = 314 / 368;
const PICTURE_H = 0.72;
/** Steps of a soft fade to the card's color at the bottom of the picture. */
const FADE = [0.08, 0.16, 0.26, 0.38, 0.52, 0.68, 0.84];
/** The most unlocks shown; the Ruler screen has them all. */
const MAX_ITEMS = 6;

export function LevelUpCard({ from, to, ruler, onClose }: { from: number; to: number; ruler: Ruler | null; onClose: () => void }) {
  const opened = unlockLadder()
    .filter((u) => u.level > from && u.level <= to)
    .flatMap((u) => u.entries);
  const next = nextUnlocks(to, 1)[0];
  return (
    <Celebration
      id={`level:${to}`}
      title={`Level ${to}!`}
      plate={PLATE.proud}
      chargeMs={320}
      onBurst={() => celebrate('levelUp')}
      picture={(m) => <HeroPicture m={m} ruler={ruler} level={to} />}
      button="Onward"
      footer="Long may you walk"
      onClose={onClose}>
      {(m) => (
        <>
          <Rise m={m}>
            <Text style={styles.congrats}>{ruler ? `Congratulations, ${rulerTitle(ruler.name, ruler.hero)}!` : 'Congratulations, Ruler!'}</Text>
            <Text style={lairStyles.blurb}>Your steps have made your name known across the realm.</Text>
          </Rise>
          {opened.length > 0 ? (
            <>
              <SectionTitle text="NOW WITHIN REACH" />
              <Unlocks m={m} items={opened.slice(0, MAX_ITEMS)} />
            </>
          ) : (
            next && (
              <>
                <SectionTitle text={`NEXT, AT LEVEL ${next.level}`} />
                <Unlocks m={m} items={next.entries.slice(0, 3)} faded />
              </>
            )
          )}
        </>
      )}
    </Celebration>
  );
}

/** The hero's banner, and the level landing on its shield over it. */
function HeroPicture({ m, ruler, level }: { m: Moment; ruler: Ruler | null; level: number }) {
  const w = m.width;
  const h = w * PICTURE_H;
  const x = w / 2;
  const y = h - 78;
  return (
    <View style={{ width: w, height: h }}>
      <Animated.Image
        source={HERO_ART[ruler?.hero ?? 'wayfinder'].banner}
        accessibilityIgnoresInvertColors
        style={[
          styles.abs,
          { width: w, height: w / BANNER_RATIO, top: -w * 0.1 },
          { transform: [{ scale: m.hero.interpolate({ inputRange: [0, 1], outputRange: [1.1, 1] }) }] },
        ]}
      />
      {FADE.map((opacity, i) => (
        <View key={i} style={[styles.fade, { top: h * (0.58 + i * 0.06), opacity }]} />
      ))}
      <Rays m={m} x={x} y={y} size={280} strength={0.7} />
      <Animated.View
        accessible
        accessibilityLabel={`Ruler level ${level}`}
        style={[
          styles.medal,
          { left: x - 80, top: y - 50 },
          {
            opacity: m.hero.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [{ scale: m.hero.interpolate({ inputRange: [0, 1], outputRange: [2.4, 1] }) }],
          },
        ]}>
        <Image source={LAUREL} style={[styles.laurel, styles.mirrored]} />
        <View style={styles.shieldBox}>
          <Image source={SHIELD} style={styles.shield} />
          <Text style={styles.level} numberOfLines={1} adjustsFontSizeToFit>
            {level}
          </Text>
        </View>
        <Image source={LAUREL} style={styles.laurel} />
      </Animated.View>
      <Burst m={m} x={x} y={y} size={200} />
    </View>
  );
}

function Unlocks({ m, items, faded }: { m: Moment; items: UnlockItem[]; faded?: boolean }) {
  return (
    <View style={styles.unlocks}>
      {items.map((item, i) => (
        <Pop key={item.name} m={m} i={i} n={items.length} style={styles.unlock} label={item.note ? `${item.name}, ${item.note}` : item.name}>
          <Image
            source={unlockArt(item.art)}
            style={[styles.art, item.art.kind === 'unit' && styles.artUnit, faded && styles.faded]}
            resizeMode={item.art.kind === 'unit' ? 'cover' : 'contain'}
          />
          <Text style={styles.name} numberOfLines={2}>
            {item.name}
          </Text>
          {item.note && (
            <Text style={styles.note} numberOfLines={2}>
              {item.note}
            </Text>
          )}
        </Pop>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute', left: 0 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: LAIR_NAVY },
  medal: { position: 'absolute', width: 160, height: 100, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  shieldBox: { width: 78, height: 90, alignItems: 'center', justifyContent: 'center' },
  shield: { ...StyleSheet.absoluteFill, width: 78, height: 90 },
  laurel: { width: 36, height: 56 },
  mirrored: { transform: [{ scaleX: -1 }] },
  level: {
    color: UI.cream,
    fontFamily: FONT.title,
    fontSize: 38,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    maxWidth: 58,
    marginTop: -4,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 2 },
  },
  congrats: { color: UI.cream, fontFamily: FONT.title, fontSize: 20, fontWeight: '800', textAlign: 'center', marginTop: 12, paddingHorizontal: 20 },
  unlocks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 10, paddingHorizontal: 10 },
  unlock: {
    width: 106,
    minHeight: 112,
    alignItems: 'center',
    padding: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(6,18,34,0.85)',
  },
  art: { width: 60, height: 56 },
  artUnit: { width: 56, borderRadius: 10, borderWidth: 1, borderColor: UI.goldLine },
  faded: { opacity: 0.6 },
  name: { color: UI.cream, fontFamily: FONT.title, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 5 },
  note: { color: UI.muted, fontSize: 12, textAlign: 'center', marginTop: 1 },
});
