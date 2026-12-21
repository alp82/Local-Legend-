// The announcement shown once when a walk captures a mine (it comes onto the player's land) or
// opens a chest (collects a detour offer), with the battle report's fanfare (celebration.tsx): the
// painting bursting into light, what happened, and what it gave or will give. Deed tiers ready to
// claim get the same: the medal in its wreath, the rewards waiting, and the way to the Deeds screen.
// lib/newsApi.ts picks what to show; the server decides everything that happened.

import { router } from 'expo-router';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';

import { deedTierName, rewardText } from '@/lib/deeds';
import { REWARD_COLORS } from '@/lib/detours';
import { celebrate } from '@/lib/feedback';
import { mineCard, mineForSite } from '@/lib/mines';
import { type NewsChest, type NewsDeed, type NewsDeeds, type NewsItem, newsKey } from '@/lib/newsApi';
import { type DeedId, type DeedTierId, rules } from '@/lib/rules.generated';

import { CHEST_HERO, CHEST_HERO_RATIO, CHEST_NAMES } from './cache-card';
import { Burst, Celebration, LootTiles, type Moment, Pop, Rays, Rise } from './celebration';
import { DeedMedal, TIER_COLOR } from './deed-medal';
import { LAIR_ART, lairStyles, PLATE, RuledLine, SectionTitle } from './lair-ui';
import { MedalWreath, WREATH } from './medal-wreath';
import { mineArt } from './mine-card';
import { ScoutReportPopup } from './scouts';
import { FONT, UI } from './theme';

export function NewsCard({ item, rulerLevel, onClose }: { item: NewsItem; rulerLevel: number; onClose: () => void }) {
  if (item.kind === 'scout') return <ScoutReportPopup mission={item} onClose={onClose} />;
  if (item.kind === 'deed') return <DeedReadyCard item={item} onClose={onClose} />;
  return <FindCard item={item} rulerLevel={rulerLevel} onClose={onClose} />;
}

/** How many of the deeds ready at once are listed; the rest are a line. */
const DEEDS_SHOWN = 3;
const deedOf = (d: NewsDeed) => rules.deeds.list.find((x) => x.id === d.deed);
const tierOf = (d: NewsDeed) => deedOf(d)?.tiers.find((t) => t.tier === d.tier);

/** Deed tiers ready to claim: which ones, what they'll pay, and the way to the Deeds screen to claim them. */
function DeedReadyCard({ item, onClose }: { item: NewsDeeds; onClose: () => void }) {
  const n = item.ready.length;
  const one = n === 1 ? tierOf(item) : null;
  const shown = item.ready.slice(0, DEEDS_SHOWN);
  return (
    <Celebration
      id={newsKey(item)}
      color={TIER_COLOR[item.tier]}
      title={n === 1 ? 'Deed ready!' : `${n} Deeds ready!`}
      plate={PLATE.gold}
      chargeMs={320}
      onBurst={() => celebrate('deed')}
      picture={(m) => <MedalPicture m={m} deed={item.deed} tier={item.tier} />}
      button={n === 1 ? 'Claim it in Deeds' : 'Claim them in Deeds'}
      onButton={() => router.push('/deeds')}
      later="Later"
      onClose={onClose}>
      {(m) => (
        <>
          <Rise m={m}>
            <RuledLine>{n === 1 ? (deedOf(item)?.name ?? 'A deed') : 'The realm sings your name'}</RuledLine>
            {n === 1 && <Text style={lairStyles.blurb}>{deedOf(item)?.description}</Text>}
          </Rise>
          <SectionTitle text={n === 1 ? 'ITS REWARD WAITS' : 'THEIR REWARDS WAIT'} />
          {one ? (
            <LootTiles m={m} loot={{ ...one.reward, xp: one.xp }} />
          ) : (
            <View style={styles.deeds}>
              {shown.map((d, i) => {
                const tier = tierOf(d);
                const name = deedTierName(d.deed, d.tier);
                const reward = tier ? rewardText(tier) : '';
                return (
                  <Pop key={d.id} m={m} i={i} n={shown.length} style={styles.deed} label={`${name}: ${reward}`}>
                    <DeedMedal deed={d.deed} medal={d.tier} size={46} />
                    <View style={styles.deedText}>
                      <Text style={styles.deedName} numberOfLines={1} adjustsFontSizeToFit>
                        {name}
                      </Text>
                      <Text style={styles.deedReward} numberOfLines={1} adjustsFontSizeToFit>
                        {reward}
                      </Text>
                    </View>
                  </Pop>
                );
              })}
            </View>
          )}
          {n > shown.length && (
            <Rise m={m}>
              <Text style={styles.note}>{`And ${n - shown.length} more.`}</Text>
            </Rise>
          )}
        </>
      )}
    </Celebration>
  );
}

/** What's inside, by the kind of chest. */
const CHEST_LINES: Record<NewsChest['rewardKind'], string> = {
  common: 'The lid gives way, and the old treasure is yours.',
  crystal: 'Cold blue light spills out: crystal, still humming.',
  gem: 'The lid flies open on a glitter of gems!',
};
const CHEST_PLATES: Record<NewsChest['rewardKind'], string> = { common: PLATE.won, crystal: '#1E5C86', gem: '#7A2A6E' };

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
      plate={PLATE.won}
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

/** The deed's medal landing in its laurel wreath, in turning light. */
function MedalPicture({ m, deed, tier }: { m: Moment; deed: DeedId; tier: DeedTierId }) {
  const w = m.width;
  const h = MEDAL_TOP + WREATH.height + MEDAL_BOTTOM;
  const x = w / 2;
  const y = MEDAL_TOP + WREATH.cy;
  return (
    <View style={[styles.stage, { width: w, height: h }]}>
      <Rays m={m} x={x} y={y} size={360} strength={0.85} />
      <Animated.View
        style={[
          styles.abs,
          { left: x - WREATH.cx, top: MEDAL_TOP },
          {
            opacity: m.hero.interpolate({ inputRange: [0, 0.3], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [{ scale: m.hero.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }],
          },
        ]}>
        <MedalWreath deed={deed} tier={tier} />
      </Animated.View>
      <Burst m={m} x={x} y={y} />
    </View>
  );
}

/** The space above the medal, and under its ribbon before the title plate, in dp. */
const MEDAL_TOP = 22;
const MEDAL_BOTTOM = 34;
/** The open chest's painting (scripts/cut-lair-art.mjs): its shape, and its width as a share of the card's. */
const OPEN_RATIO = 178 / 842;
const OPEN_SPAN = 1.5;
/** How far the title plate reaches up over the picture, in dp (lair-ui.tsx). */
const PLATE_OVERLAP = 26;
/** The chest's tilt as it rattles, in degrees, over the wait before it bursts. */
const RATTLE = [0, 0, -1.5, 1.5, 0, 0, -2.5, 2.5, -2.5, 2, 0, -3.5, 3.5, -4, 4, -4, 4, 0];

const styles = StyleSheet.create({
  stage: { overflow: 'hidden' },
  abs: { position: 'absolute' },
  deeds: { gap: 8, marginTop: 10, paddingHorizontal: 16 },
  deed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(6,18,34,0.85)',
  },
  deedText: { flex: 1, gap: 2 },
  deedName: { color: UI.cream, fontFamily: FONT.title, fontSize: 17, fontWeight: '800' },
  deedReward: { color: UI.goldText, fontSize: 14, fontWeight: '700' },
  daily: { color: UI.cream, fontFamily: FONT.title, fontSize: 17, fontWeight: '800', textAlign: 'center', marginTop: 14, paddingHorizontal: 16 },
  note: { color: UI.muted, fontSize: 13, textAlign: 'center', marginTop: 8, paddingHorizontal: 20 },
});
