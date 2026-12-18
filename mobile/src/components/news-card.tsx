// The announcement shown once when a walk captures a mine (it comes onto the player's land) or
// opens a chest (collects a detour offer), with the battle report's fanfare (celebration.tsx): the
// painting bursting into light, what happened, and what it gave or will give. Also the small one
// for deed tiers ready to claim, with the way to the Deeds screen.
// lib/newsApi.ts picks what to show; the server decides everything that happened.

import { router } from 'expo-router';
import { Animated, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { deedTierName } from '@/lib/deeds';
import { REWARD_COLORS } from '@/lib/detours';
import { celebrate } from '@/lib/feedback';
import { mineCard, mineForSite } from '@/lib/mines';
import { type NewsChest, type NewsDeeds, type NewsItem, newsKey } from '@/lib/newsApi';

import { CHEST_HERO, CHEST_HERO_RATIO, CHEST_NAMES } from './cache-card';
import { Burst, Celebration, LootTiles, type Moment, Rays, Rise } from './celebration';
import { DeedMedal } from './deed-medal';
import { LAIR_ART, lairStyles, RuledLine, SectionTitle } from './lair-ui';
import { mineArt } from './mine-card';
import { ScoutReportPopup } from './scouts';
import { FONT, UI } from './theme';
import { Button, Card, TEXT, Title } from './ui';

export function NewsCard({ item, rulerLevel, onClose }: { item: NewsItem; rulerLevel: number; onClose: () => void }) {
  if (item.kind === 'scout') return <ScoutReportPopup mission={item} onClose={onClose} />;
  if (item.kind === 'deed') return <DeedReadyCard item={item} onClose={onClose} />;
  return <FindCard item={item} rulerLevel={rulerLevel} onClose={onClose} />;
}

/** Deed tiers ready to claim: which ones, and the way to the Deeds screen to claim them. */
function DeedReadyCard({ item, onClose }: { item: NewsDeeds; onClose: () => void }) {
  const n = item.ready.length;
  const names = item.ready.slice(0, 3).map((d) => deedTierName(d.deed, d.tier));
  const more = n - names.length;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <Card strong style={styles.deedCard}>
          <View style={styles.deedHead} accessibilityViewIsModal>
            <DeedMedal deed={item.deed} medal={item.tier} size={64} />
            <Title size={22} style={styles.deedTitle}>
              {n === 1 ? 'A Deed is ready to claim' : `${n} Deeds are ready to claim`}
            </Title>
            <Text style={[TEXT.body, styles.deedNames]}>{`${names.join(', ')}${more > 0 ? `, and ${more} more` : ''}`}</Text>
          </View>
          <Button
            label="See Deeds"
            onPress={() => {
              onClose();
              router.push('/deeds');
            }}
          />
          <Button label="Later" kind="secondary" onPress={onClose} />
        </Card>
      </View>
    </Modal>
  );
}

/** What's inside, by the kind of chest. */
const CHEST_LINES: Record<NewsChest['rewardKind'], string> = {
  common: 'The lid gives way, and the old treasure is yours.',
  crystal: 'Cold blue light spills out: crystal, still humming.',
  gem: 'The lid flies open on a glitter of gems!',
};
const CHEST_PLATES: Record<NewsChest['rewardKind'], string> = { common: '#1F6A3A', crystal: '#1E5C86', gem: '#7A2A6E' };

/** A mine captured or a chest opened. */
function FindCard({ item, rulerLevel, onClose }: { item: Exclude<NewsItem, { kind: 'scout' | 'deed' }>; rulerLevel: number; onClose: () => void }) {
  if (item.kind === 'chest') {
    return (
      <Celebration
        id={newsKey(item)}
        color={REWARD_COLORS[item.rewardKind]}
        title="Chest opened!"
        plate={CHEST_PLATES[item.rewardKind]}
        chargeMs={1000}
        onBurst={() => celebrate('chest', item.rewardKind)}
        picture={(m) => <ChestPicture m={m} />}
        button="Claim Treasure"
        footer="Glory to the realm"
        onClose={onClose}>
        {(m) => (
          <>
            <Rise m={m}>
              <RuledLine>{item.name ? `${CHEST_NAMES[item.rewardKind]} at ${item.name}` : `${CHEST_NAMES[item.rewardKind]} off your route`}</RuledLine>
              <Text style={lairStyles.blurb}>{CHEST_LINES[item.rewardKind]}</Text>
            </Rise>
            <SectionTitle text="YOU FOUND" />
            <LootTiles m={m} loot={{ ...item.reward, xp: item.xp }} />
            <Rise m={m}>
              <Text style={styles.note}>Already in your treasury.</Text>
            </Rise>
          </>
        )}
      </Celebration>
    );
  }
  const mine = mineForSite(item.subtype);
  const info = mine ? mineCard(mine, true, rulerLevel) : null;
  const reward = item.reward;
  return (
    <Celebration
      id={newsKey(item)}
      title="Mine captured!"
      plate="#1F6A3A"
      chargeMs={320}
      onBurst={() => celebrate('deed')}
      picture={(m) => <MinePicture m={m} art={mine ? mineArt(mine) : null} />}
      button="Glory to the realm"
      onClose={onClose}>
      {(m) => (
        <>
          <Rise m={m}>
            <RuledLine>{`${info?.name ?? 'A mine'}${item.name ? ` · ${item.name}` : ''}`}</RuledLine>
            <Text style={lairStyles.blurb}>Your banner flies over it: it stands on your land now.</Text>
          </Rise>
          {reward && (
            <>
              <SectionTitle text="ITS FIRST YIELD" />
              <LootTiles m={m} loot={reward} />
            </>
          )}
          {info && (
            <Rise m={m}>
              <Text style={styles.daily}>{`From tomorrow: +${info.outputPerDay} ${info.produces} every day`}</Text>
              <Text style={styles.note}>{info.hint}</Text>
            </Rise>
          )}
        </>
      )}
    </Celebration>
  );
}

/** The overgrown chest rattles harder and harder, then bursts open on its gold. */
function ChestPicture({ m }: { m: Moment }) {
  const w = m.width;
  const h = w / CHEST_HERO_RATIO + PLATE_OVERLAP;
  const openW = w * OPEN_SPAN;
  const openH = openW * OPEN_RATIO;
  // Where the light pours out of the open chest.
  const x = w / 2;
  const top = h - PLATE_OVERLAP - openH;
  const y = top + openH * 0.38;
  return (
    <View style={[styles.stage, { width: w, height: h }]}>
      <Animated.View
        style={[
          styles.abs,
          {
            opacity: m.hero.interpolate({ inputRange: [0, 0.25], outputRange: [1, 0], extrapolate: 'clamp' }),
            transform: [
              { scale: m.charge.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) },
              { rotate: m.charge.interpolate({ inputRange: RATTLE.map((_, i) => i / (RATTLE.length - 1)), outputRange: RATTLE.map((d) => `${d}deg`) }) },
            ],
          },
        ]}>
        <Image source={CHEST_HERO} style={{ width: w, height: w / CHEST_HERO_RATIO }} accessibilityIgnoresInvertColors />
      </Animated.View>
      <Animated.Image
        source={LAIR_ART.chest}
        accessibilityIgnoresInvertColors
        style={[
          styles.abs,
          { width: openW, height: openH, left: (w - openW) / 2 + openW * 0.016, top },
          {
            opacity: m.hero.interpolate({ inputRange: [0, 0.25], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [{ scale: m.hero.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
          },
        ]}
      />
      <Rays m={m} x={x} y={y} size={320} strength={0.6} />
      <Burst m={m} x={x} y={y} size={240} />
    </View>
  );
}

/** The mine's painting landing in turning light. */
function MinePicture({ m, art }: { m: Moment; art: number | null }) {
  const w = m.width;
  const h = 206;
  return (
    <View style={[styles.stage, { width: w, height: h }]}>
      <Rays m={m} x={w / 2} y={h * 0.46} size={360} strength={0.8} />
      {art && (
        <Animated.Image
          source={art}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          style={[
            styles.abs,
            { width: 220, height: 166, left: w / 2 - 110, top: 10 },
            {
              opacity: m.hero.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: 'clamp' }),
              transform: [{ scale: m.hero.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
            },
          ]}
        />
      )}
      <Burst m={m} x={w / 2} y={h * 0.46} />
    </View>
  );
}

/** The open chest's painting (scripts/cut-lair-art.mjs): its shape, and its width as a share of the card's. */
const OPEN_RATIO = 178 / 842;
const OPEN_SPAN = 1.5;
/** How far the title plate reaches up over the picture, in dp (lair-ui.tsx). */
const PLATE_OVERLAP = 26;
/** The chest's tilt as it rattles, in degrees, over the wait before it bursts. */
const RATTLE = [0, 0, -1.5, 1.5, 0, 0, -2.5, 2.5, -2.5, 2, 0, -3.5, 3.5, -4, 4, -4, 4, 0];

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: UI.scrim },
  stage: { overflow: 'hidden' },
  abs: { position: 'absolute' },
  daily: { color: UI.cream, fontFamily: FONT.title, fontSize: 17, fontWeight: '800', textAlign: 'center', marginTop: 14, paddingHorizontal: 16 },
  note: { color: UI.muted, fontSize: 13, textAlign: 'center', marginTop: 8, paddingHorizontal: 20 },
  deedCard: { width: '100%', maxWidth: 340, gap: 10 },
  deedHead: { alignItems: 'center', gap: 8, marginBottom: 4 },
  deedTitle: { textAlign: 'center' },
  deedNames: { textAlign: 'center' },
});
