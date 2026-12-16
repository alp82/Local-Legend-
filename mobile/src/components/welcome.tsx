// The welcome pages a new player sees before picking a hero (docs/tutorial.md): three pages,
// swiped or tapped through, on what the game is. Walk to claim land and earn, build the town,
// and hold back the Mist. The first steps (components/tutorial-bar.tsx) teach the rest by doing.
// Also opened from the Ruler screen ("How to play"), with a close button.

import { useRef, useState } from 'react';
import { Image, type ImageSourcePropType, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MONSTER_ART } from './camp-card';
import { FONT, RADIUS, UI } from './theme';
import { Button } from './ui';

const WALKER = require('@/assets/heroes/pathfinder-banner.jpg');
const TOWN = require('@/assets/kingdom/scene.jpg');
const TOWN_RATIO = 1672 / 941; // the painting's height over its width
const LAIR = require('@/assets/lair/card-hero.jpg');
const LAIR_RATIO = 358 / 135; // its width over its height

type Page = { kicker: string; title: string; text: string; points: { icon: ImageSourcePropType; text: string }[] };

const PAGES: Page[] = [
  {
    kicker: 'YOUR WALKS',
    title: 'Every step builds your legend',
    text: 'The streets you walk in real life become your land on the map.',
    points: [
      { icon: require('@/assets/ui/resource-gold.png'), text: 'Walking pays gold, wood and stone.' },
      { icon: require('@/assets/ui/icon-steps.png'), text: 'New streets pay the most, and earn your Ruler levels.' },
    ],
  },
  {
    kicker: 'YOUR KINGDOM',
    title: 'Raise a town worth defending',
    text: 'Spend what you earn on buildings, and each one opens something new.',
    points: [
      { icon: require('@/assets/ui/icon-hammer.png'), text: 'One construction a day, three on your first.' },
      { icon: require('@/assets/ui/icon-castle.png'), text: 'Your Keep pays gold every day, even when you rest.' },
    ],
  },
  {
    kicker: 'THE MIST',
    title: 'Hold back the Mist',
    text: 'Every Sunday night the Mist surges against your land.',
    points: [
      { icon: require('@/assets/ui/icon-shield.png'), text: 'Walls and soldiers at home hold it back.' },
      { icon: require('@/assets/ui/icon-swords.png'), text: 'Raid the lairs hiding in the Mist for loot.' },
    ],
  },
];

function Art({ page, width, height }: { page: number; width: number; height: number }) {
  if (page === 0) return <Image source={WALKER} style={{ width, height }} resizeMode="cover" accessibilityIgnoresInvertColors />;
  if (page === 1) {
    // The town from just below the sky, so the Keep stands at the top.
    const h = width * TOWN_RATIO;
    return (
      <View style={{ width, height, overflow: 'hidden' }}>
        <Image source={TOWN} style={{ width, height: h, marginTop: -h * 0.1 }} accessibilityIgnoresInvertColors />
      </View>
    );
  }
  const lairH = width / LAIR_RATIO;
  const face = Math.min(64, (width - 5 * 12) / 4);
  return (
    <View style={{ width, height, backgroundColor: UI.well }}>
      <Image source={LAIR} style={{ width, height: lairH }} accessibilityIgnoresInvertColors />
      <View style={styles.faces}>
        {Object.values(MONSTER_ART).map((src, i) => (
          <Image key={i} source={src} style={[styles.face, { width: face, height: face, borderRadius: face / 2 }]} />
        ))}
      </View>
    </View>
  );
}

export function Welcome({ onDone, onClose, last = 'Choose your hero' }: { onDone: () => void; onClose?: () => void; last?: string }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const artW = width - 40;
  const artH = Math.min(artW * 1.05, height * 0.42);

  function go(next: number) {
    if (next >= PAGES.length) {
      onDone();
      return;
    }
    setPage(next);
    scroll.current?.scrollTo({ x: next * width, animated: true });
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) }]}>
      <View style={styles.topRow}>
        {onClose ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={10} style={styles.topButton}>
            <Text style={styles.topText}>✕</Text>
          </Pressable>
        ) : (
          <View />
        )}
        {page < PAGES.length - 1 && (
          <Pressable accessibilityRole="button" onPress={() => go(PAGES.length)} hitSlop={10} style={styles.topButton}>
            <Text style={styles.topText}>Skip</Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        ref={scroll}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        style={styles.pager}>
        {PAGES.map((p, i) => (
          <ScrollView key={p.kicker} style={{ width }} contentContainerStyle={styles.page} bounces={false} showsVerticalScrollIndicator={false}>
            <View style={styles.frame}>
              <Art page={i} width={artW} height={artH} />
            </View>
            <Text style={styles.kicker}>{p.kicker}</Text>
            <Text style={styles.title} accessibilityRole="header">
              {p.title}
            </Text>
            <Text style={styles.text}>{p.text}</Text>
            <View style={styles.points}>
              {p.points.map((pt) => (
                <View key={pt.text} style={styles.point}>
                  <Image source={pt.icon} style={styles.pointIcon} />
                  <Text style={styles.pointText}>{pt.text}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        ))}
      </ScrollView>

      <View style={styles.bottom}>
        <View style={styles.dots} accessible accessibilityLabel={`Page ${page + 1} of ${PAGES.length}`}>
          {PAGES.map((p, i) => (
            <View key={p.kicker} style={[styles.dot, i === page && styles.dotOn]} />
          ))}
        </View>
        <Button label={page === PAGES.length - 1 ? last : 'Next'} onPress={() => go(page + 1)} style={styles.button} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.night },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, minHeight: 32 },
  topButton: { paddingVertical: 4, paddingHorizontal: 6 },
  topText: { color: UI.muted, fontSize: 16, fontWeight: '700' },
  pager: { flex: 1 },
  page: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, alignItems: 'center' },
  frame: { borderRadius: RADIUS.card + 2, borderWidth: 2, borderColor: UI.goldLine, overflow: 'hidden', backgroundColor: UI.well },
  faces: { flex: 1, flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center' },
  face: { borderWidth: 2, borderColor: UI.line },
  kicker: { color: UI.goldText, fontSize: 12, fontWeight: '800', letterSpacing: 2, marginTop: 18 },
  title: { color: UI.cream, fontFamily: FONT.title, fontSize: 26, fontWeight: '700', textAlign: 'center', marginTop: 6 },
  text: { color: UI.text, fontSize: 16, lineHeight: 22, textAlign: 'center', marginTop: 8 },
  points: { alignSelf: 'stretch', gap: 10, marginTop: 16 },
  point: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: UI.ink, borderRadius: RADIUS.box, borderWidth: 1, borderColor: UI.lineSoft, padding: 10 },
  pointIcon: { width: 28, height: 28 },
  pointText: { flex: 1, color: UI.text, fontSize: 14, lineHeight: 19 },
  bottom: { paddingHorizontal: 20, gap: 14 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: UI.faint },
  dotOn: { width: 22, backgroundColor: UI.gold },
  button: { alignSelf: 'stretch' },
});
