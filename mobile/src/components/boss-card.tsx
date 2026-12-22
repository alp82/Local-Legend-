// The weekend boss's card, opened from its pin on the map or from the activity bar: who it is, when
// it's here and how far, your Attack against its health, what beating it brings, and its other
// places. The button fights it when the player is close enough; until then it's practice, which
// anyone can do any day. Location is asked for only when they tap Fight.

import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { Bosses, BossSpot } from '@/lib/bossApi';
import { ARTIFACTS, artifactGives, BOSSES, bossStatus, bossWhen, distanceText, inReach, metersBetween, nearestSpot, ODDS, oddsOf, spotName } from '@/lib/bosses';
import { tap } from '@/lib/feedback';
import { watchLiveLocation } from '@/lib/liveLocation';
import { openSettings, permissionState, requestForeground } from '@/lib/tracking';
import { unitPlural } from '@/lib/units';

import { ArtifactMedal, BOSS_ART, BOSS_RATIO } from './boss-art';
import { LootTiles } from './celebration';
import { lairStyles, MainButton, NamePlate, popupWidth, PopupCard, QuietButton, RuledLine, SectionTitle, StatusBox, Versus } from './lair-ui';
import { FONT, UI } from './theme';

export type Here = { at: [lng: number, lat: number]; accuracyM: number };

const fmt = new Intl.NumberFormat('en-US');
/** How long the phone may take to say where it is. */
const FIX_MS = 10_000;

/** The player's position while the card is open, if the app may know it. */
function useHere(known: boolean): Here | null {
  const [here, setHere] = useState<Here | null>(null);
  useEffect(() => {
    if (!known) return;
    return watchLiveLocation((l) => setHere({ at: [l.coords.longitude, l.coords.latitude], accuracyM: l.coords.accuracy ?? 0 }));
  }, [known]);
  return here;
}

async function findMe(): Promise<Here | null> {
  const fix = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_MS)),
  ]);
  return fix && { at: [fix.coords.longitude, fix.coords.latitude], accuracyM: fix.coords.accuracy ?? 0 };
}

export function BossCard({
  bosses,
  spotId,
  canLocate,
  now,
  onSpot,
  onFight,
  onPractice,
  onClose,
}: {
  bosses: Bosses;
  /** The place it was opened from. */
  spotId: number | null;
  /** The phone lets the app know where it is. */
  canLocate: boolean;
  now: number;
  /** Shows another of its places on the map. */
  onSpot: (spot: BossSpot) => void;
  onFight: (spot: BossSpot, here: Here) => void;
  onPractice: () => void;
  onClose: () => void;
}) {
  const width = popupWidth(useWindowDimensions().width);
  const [allowed, setAllowed] = useState(canLocate);
  const here = useHere(allowed);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; settings?: boolean } | null>(null);

  const { rules, spots, reward } = bosses;
  const info = BOSSES[bosses.boss];
  const status = bossStatus(bosses, now);
  const spot = spots.find((s) => s.id === spotId) ?? spots[0] ?? null;
  const away = (s: BossSpot) => (here ? metersBetween(here.at, [s.lng, s.lat]) : null);
  const closest = nearestSpot(spots, here?.at ?? null);
  const near = !!here && !!closest && inReach(away(closest) ?? Infinity, here.accuracyM, rules);
  const odds = oddsOf(bosses.attack, bosses.health, rules);
  const artifact = bosses.artifacts.find((a) => a.id === info.artifact);
  const weekly = `One fight a weekend, win or lose. You never lose units to a boss.`;

  async function fight() {
    if (busy) return;
    tap();
    setMessage(null);
    setBusy(true);
    try {
      let state = await permissionState();
      if (state === 'foreground-ask') state = await requestForeground();
      if (state.startsWith('foreground')) {
        setMessage({ text: 'The game needs your location to know you’re there.', settings: state === 'foreground-denied' });
        return;
      }
      setAllowed(true);
      const me = (near && here) || (await findMe());
      const target = me && nearestSpot(spots, me.at);
      if (!me || !target) {
        setMessage({ text: 'Your phone can’t tell where you are yet. Try again in a moment.' });
        return;
      }
      const m = metersBetween(me.at, [target.lng, target.lat]);
      if (inReach(m, me.accuracyM, rules)) onFight(target, me);
      else setMessage({ text: `You’re ${distanceText(m)} away. Get within ${rules.radiusM} m of it.` });
    } catch {
      setMessage({ text: 'Your phone can’t tell where you are yet. Try again in a moment.' });
    } finally {
      setBusy(false);
    }
  }

  const over = status === 'won' || status === 'lost';
  const spotAway = spot && away(spot);
  return (
    <PopupCard onClose={onClose}>
      <View style={{ width, height: width / BOSS_RATIO - 34 }}>
        <Image source={BOSS_ART[bosses.boss]} style={[{ width, height: width / BOSS_RATIO }, over && styles.gone]} accessibilityIgnoresInvertColors />
      </View>
      <NamePlate text={info.name} />
      {spot ? (
        <RuledLine>{`${spotName(spot)} · ${spotAway === null ? `${distanceText(spot.distanceM)} from home` : `${distanceText(spotAway)} away`}`}</RuledLine>
      ) : (
        <RuledLine>{bosses.needsPlace ? 'Walk once, and it will find you' : 'Looking for its places…'}</RuledLine>
      )}
      <Text style={lairStyles.blurb}>{info.fights}</Text>

      {over ? (
        <StatusBox
          good={status === 'won'}
          text={`${status === 'won' ? 'Beaten!' : 'It got away this time.'} Next Saturday: ${BOSSES[bosses.next].name}. ${unitPlural(bosses.nextWeakTo)} hit it half again as hard.`}
        />
      ) : (
        <>
          <StatusBox text={status === 'here' && here && !near && closest ? `${distanceText(away(closest) ?? 0)} to go. ${bossWhen(bosses, now)}.` : `${bossWhen(bosses, now)}.`} good={near && status === 'here'} />

          <SectionTitle text="THE FIGHT" />
          <Versus
            attack={fmt.format(bosses.attack)}
            defense={fmt.format(bosses.health)}
            attackColor={odds === 'no' ? UI.bad : UI.good}
            attackLabel="Your Attack"
            defenseLabel="Its health"
            tone={odds === 'no' ? 'bad' : odds === 'hard' ? 'plain' : 'good'}>
            <Text style={[lairStyles.outcome, { color: odds === 'no' ? UI.bad : odds === 'hard' ? UI.goldText : UI.good }]}>{ODDS[odds]}</Text>
          </Versus>
          <Text style={lairStyles.tip}>{`${unitPlural(bosses.weakTo)} at home hit it half again as hard.`}</Text>

          <SectionTitle text="IF YOU WIN" />
          {artifact && (
            <View style={styles.prize}>
              <ArtifactMedal id={artifact.id} pieces={artifact.stars > 0 ? 3 : artifact.pieces + 1} stars={artifact.stars} size={76} />
              <View style={styles.flex}>
                <Text style={styles.prizeName}>{`A piece of the ${ARTIFACTS[artifact.id].name}`}</Text>
                <Text style={styles.prizeText}>{`${artifactGives(artifact.id, artifact.each)}, for good. Merge ${rules.mergePieces} for ${Math.round((artifact.great[artifact.stars] ?? artifact.great[rules.maxStars - 1]) * 100)}%.`}</Text>
              </View>
            </View>
          )}
          <LootTiles loot={reward} />
        </>
      )}

      {!over && spots.length > 1 && (
        <>
          <SectionTitle text="WHERE TO FIND IT" />
          <View style={styles.places}>
            {spots.map((s) => {
              const m = away(s);
              return (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: s.id === spot?.id }}
                  accessibilityHint="Shows it on the map"
                  onPress={() => onSpot(s)}
                  style={({ pressed }) => [styles.place, s.id === spot?.id && styles.placeOn, pressed && styles.pressed]}>
                  <Text style={styles.placeName} numberOfLines={1}>
                    {spotName(s)}
                  </Text>
                  <Text style={styles.placeFar}>{distanceText(m ?? s.distanceM)}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      {status === 'here' && !over ? (
        <>
          <Text style={lairStyles.tip}>{here && !near ? `Get within ${rules.radiusM} m to fight. ${weekly}` : weekly}</Text>
          {here && !near ? (
            <MainButton label="Practice" onPress={onPractice} />
          ) : (
            <>
              <MainButton label="Fight" busy={busy} disabled={!spot} onPress={() => void fight()} />
              {message && <Text style={lairStyles.message}>{message.text}</Text>}
              {message?.settings && <QuietButton label="Open settings" onPress={() => void openSettings()} />}
              <QuietButton label="Practice first" onPress={onPractice} disabled={busy} />
            </>
          )}
        </>
      ) : (
        <>
          {!over && <Text style={lairStyles.tip}>{`On the weekend, get within ${rules.radiusM} m of it to fight.`}</Text>}
          <MainButton label="Practice" onPress={onPractice} />
        </>
      )}
    </PopupCard>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.75 },
  gone: { opacity: 0.45 },
  prize: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10, marginHorizontal: 18 },
  prizeName: { color: UI.cream, fontFamily: FONT.title, fontSize: 17, fontWeight: '800' },
  prizeText: { color: UI.text, fontSize: 13, lineHeight: 18, marginTop: 2 },
  places: { gap: 6, marginTop: 10, marginHorizontal: 16 },
  place: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: UI.line,
    backgroundColor: 'rgba(6,18,34,0.6)',
  },
  placeOn: { borderColor: UI.goldText },
  placeName: { flex: 1, color: UI.cream, fontFamily: FONT.title, fontSize: 15, fontWeight: '700' },
  placeFar: { color: UI.muted, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
