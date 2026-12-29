// My look (docs/my-look.md), opened from the Ruler screen: a color for the kingdom, an emblem for its
// banner, and the line walks draw on the map. A small picture of the map stays at the top and shows each
// choice at once; there's nothing to save. The choices are in lib/look.ts.

import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Image, type ImageRequireSource, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/banner';
import { BANNER, BANNER_FOOT, BANNER_SCALE, MINE_FLAGS } from '@/components/banner-art';
import { RADIUS, UI } from '@/components/theme';
import { TrailLine } from '@/components/trail-line';
import { BackButton, Card, ErrorNote, SectionLabel, TEXT, Title } from '@/components/ui';
import { useKingdom } from '@/hooks/use-kingdom';
import { changeLook, useLook } from '@/hooks/use-look';
import type { Point } from '@/lib/curve';
import { tap } from '@/lib/feedback';
import { artTier } from '@/lib/kingdom';
import { COLOR_IDS, EMBLEM_IDS, EMBLEMS, type Look, LOOK_COLORS, TRAIL_IDS, TRAILS } from '@/lib/look';
import { rules } from '@/lib/rules.generated';

const MEADOW = require('@/assets/overlays/land-meadow.png');
const MIST = require('@/assets/overlays/mist-clouds.png');
const MINE = require('@/assets/map/gold-mine-1.png');
/** The castle's paintings on the map, with their size in dp. */
const CASTLES = {
  1: { art: require('@/assets/map/home-castle-1.png'), w: 190, h: 189 },
  2: { art: require('@/assets/map/home-castle-2.png'), w: 226, h: 220 },
  3: { art: require('@/assets/map/home-castle-3.png'), w: 235, h: 247 },
};
/** The mine's painting and the canvas its flag is on, in dp. */
const MINE_SIZE = { w: 201, h: 149 };
const FLAG_PAD = { x: 16, y: 40 };

const SCENE_H = 206;
const SIDE = 12;

export default function LookScreen() {
  const insets = useSafeAreaInsets();
  const { look, error } = useLook();

  function change(next: Partial<Look>) {
    tap();
    changeLook(next);
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <Title size={26} style={styles.center}>
          My look
        </Title>
        <Scene look={look} />
        {error && <ErrorNote>{`Not saved yet. ${error}`}</ErrorNote>}
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <Choices title="Kingdom color" picked={LOOK_COLORS[look.color].name} note="The border of your land and your flags. Friends see it too.">
          {COLOR_IDS.map((id) => (
            <Choice key={id} label={LOOK_COLORS[id].name} on={id === look.color} onPress={() => change({ color: id })} style={styles.colorChoice}>
              <View style={[styles.swatch, { backgroundColor: LOOK_COLORS[id].cloth, borderColor: LOOK_COLORS[id].border }]} />
            </Choice>
          ))}
        </Choices>

        <Choices title="Emblem" picked={EMBLEMS[look.emblem]} note="On the banner beside your castle. Friends see it too.">
          {EMBLEM_IDS.map((id) => (
            <Choice key={id} label={EMBLEMS[id]} on={id === look.emblem} onPress={() => change({ emblem: id })} style={styles.emblemChoice}>
              <Banner color={look.color} emblem={id} height={90} />
            </Choice>
          ))}
        </Choices>

        <Choices title="Trail" picked={TRAILS[look.trail].name} note="The line your walk draws on the map. Only you see it.">
          {TRAIL_IDS.map((id) => (
            <Choice key={id} label={TRAILS[id].name} on={id === look.trail} onPress={() => change({ trail: id })} style={styles.trailChoice}>
              <View style={styles.trailSample}>
                <TrailLine trail={id} through={SAMPLE} />
              </View>
            </Choice>
          ))}
        </Choices>
      </ScrollView>

      <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace('/ruler'))} />
    </View>
  );
}

/** The curve in each trail's box, in dp (trailSample). */
const SAMPLE: Point[] = [
  [8, 28],
  [28, 12],
  [50, 26],
  [72, 12],
];

/** A corner of the map in the look: land and its border in the Mist, the castle, a mine and a walk. */
function Scene({ look }: { look: Look }) {
  const width = useWindowDimensions().width - 2 * SIDE;
  const { state } = useKingdom();
  const tier = artTier(state?.kingdom.buildings.keep ?? 1, rules.buildings.keep.maxLevel);
  const castle = CASTLES[tier];
  const [footX, footY] = BANNER_FOOT[tier];
  // Everything keeps the sizes it has beside each other on the map.
  const k = 118 / castle.w;
  const castleX = width * 0.36;
  const castleY = 136;
  const bannerH = BANNER.h * k * BANNER_SCALE;
  const mineK = 0.42;
  const mineX = width * 0.74;
  const mineY = 78;
  const flags: Record<string, ImageRequireSource> = MINE_FLAGS[look.color];
  const flag = flags[`mine-gold_mine-1-flag-${look.color}`];
  const walk: Point[] = [
    [width * 0.4, 146],
    [width * 0.52, 162],
    [width * 0.63, 138],
    [width * 0.72, 114],
    [width * 0.83, 122],
    [width * 0.88, 152],
  ];
  const border = LOOK_COLORS[look.color].border;
  return (
    <View
      style={[styles.scene, { height: SCENE_H }]}
      accessible
      accessibilityLabel={`Your castle with a ${LOOK_COLORS[look.color].name.toLowerCase()} border, the ${EMBLEMS[look.emblem].toLowerCase()} emblem on its banner and the ${TRAILS[look.trail].name.toLowerCase()} trail`}>
      <Image source={MIST} style={styles.mist} resizeMode="repeat" />
      <View style={[styles.land, { boxShadow: `0px 0px 14px 5px ${border}, inset 0px 0px 12px 2px ${border}` }]}>
        <Image source={MEADOW} style={styles.meadow} resizeMode="repeat" />
      </View>
      <View style={[styles.land, styles.landEdge, { borderColor: border }]} />
      <TrailLine trail={look.trail} through={walk} />
      <Image source={MINE} style={{ position: 'absolute', width: MINE_SIZE.w * mineK, height: MINE_SIZE.h * mineK, left: mineX - (MINE_SIZE.w * mineK) / 2, top: mineY - (MINE_SIZE.h * mineK) / 2 }} />
      <Image
        source={flag}
        style={{
          position: 'absolute',
          width: (MINE_SIZE.w + 2 * FLAG_PAD.x) * mineK,
          height: (MINE_SIZE.h + 2 * FLAG_PAD.y) * mineK,
          left: mineX - ((MINE_SIZE.w + 2 * FLAG_PAD.x) * mineK) / 2,
          top: mineY - ((MINE_SIZE.h + 2 * FLAG_PAD.y) * mineK) / 2,
        }}
      />
      <Image source={castle.art} style={{ position: 'absolute', width: castle.w * k, height: castle.h * k, left: castleX - (castle.w * k) / 2, top: castleY - castle.h * k + 20 }} />
      <View style={{ position: 'absolute', left: castleX + footX * k - (bannerH * BANNER.w) / BANNER.h / 2, top: castleY + 20 + footY * k - bannerH }}>
        <Banner color={look.color} emblem={look.emblem} height={bannerH} />
      </View>
    </View>
  );
}

function Choices({ title, picked, note, children }: { title: string; picked: string; note: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <SectionLabel>{title}</SectionLabel>
        <Text style={styles.picked}>{picked}</Text>
      </View>
      <Card style={styles.card}>
        <View style={styles.choices} accessibilityRole="radiogroup">
          {children}
        </View>
        <Text style={TEXT.muted}>{note}</Text>
      </Card>
    </View>
  );
}

function Choice({ label, on, onPress, style, children }: { label: string; on: boolean; onPress: () => void; style: object; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, style, on && styles.choiceOn, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.night },
  top: { paddingHorizontal: SIDE, paddingBottom: 14, gap: 14, borderBottomWidth: 1, borderBottomColor: UI.lineSoft },
  content: { paddingHorizontal: SIDE, paddingTop: 14, gap: 16 },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.7 },

  scene: { borderRadius: RADIUS.card, borderWidth: 1.5, borderColor: UI.goldLine, overflow: 'hidden', backgroundColor: '#282462' },
  mist: { ...StyleSheet.absoluteFill, width: '100%', height: '100%', opacity: 0.6 },
  land: {
    position: 'absolute',
    left: '7%',
    right: '6%',
    top: 26,
    bottom: 20,
    borderTopLeftRadius: 90,
    borderTopRightRadius: 64,
    borderBottomRightRadius: 84,
    borderBottomLeftRadius: 56,
  },
  landEdge: { borderWidth: 2 },
  meadow: { width: '100%', height: '100%', borderTopLeftRadius: 90, borderTopRightRadius: 64, borderBottomRightRadius: 84, borderBottomLeftRadius: 56 },

  section: { gap: 8 },
  heading: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 },
  picked: { color: UI.cream, fontSize: 13, fontWeight: '700' },
  card: { gap: 12, padding: 12 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  choice: { alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.box, borderWidth: 2, borderColor: 'transparent', backgroundColor: UI.well },
  choiceOn: { borderColor: UI.gold, backgroundColor: UI.raised },
  colorChoice: { width: '17.5%', height: 56 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 5 },
  emblemChoice: { width: '22.5%', height: 104 },
  trailChoice: { width: '31%', height: 56 },
  trailSample: { width: 80, height: 40 },
});
