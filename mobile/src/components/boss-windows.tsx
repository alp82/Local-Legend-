// Everything about the weekend boss that opens over the map: its card (boss-card.tsx), the fight
// (boss-fight.tsx), and how it went: the boss down and its piece of the artifact flying into place,
// or what was missing. And, once a weekend, the news that it's here.

import { randomUUID } from 'expo-crypto';
import { type ReactNode, useEffect, useState } from 'react';
import { Animated, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { setArtifacts, setBosses, useMinute } from '@/hooks/use-bosses';
import { type Artifact, type Bosses, type BossResult, type BossSpot, fightBoss, type FightFailure, type Grade, mergeArtifact } from '@/lib/bossApi';
import { ARTIFACTS, artifactGives, artifactLine, BOSSES, bossWhen, canMerge, distanceText, spotName } from '@/lib/bosses';
import type { Economy } from '@/lib/economyApi';
import { errorText } from '@/lib/errors';
import { celebrate, playSound, tap } from '@/lib/feedback';
import { unitPlural } from '@/lib/units';

import { ArtifactWindows, MergedCard } from './artifacts';
import { ArtifactMedal, BOSS_ART, BOSS_RATIO } from './boss-art';
import { BossCard, type Here } from './boss-card';
import { BossFight } from './boss-fight';
import { Burst, Celebration, LootTiles, type Moment, Rays, Rise } from './celebration';
import { lairStyles, MainButton, NamePlate, PLATE, popupWidth, PopupCard, RuledLine, SectionTitle, StatusBox, Versus } from './lair-ui';
import { FONT, UI } from './theme';

type Stage =
  | { at: 'card' }
  | { at: 'practice' }
  | { at: 'fight'; spot: BossSpot; here: Here; requestId: string }
  | { at: 'over'; result: BossResult }
  | { at: 'merge'; error: string | null }
  | { at: 'merged'; artifact: Artifact };

const FAILURES: Record<FightFailure, string> = {
  closed: 'The weekend is over, and the boss has left.',
  fought: 'You’ve already fought it this weekend.',
  gone: 'It isn’t there anymore. Close this and open it again.',
  too_far: 'You’re too far from it now.',
};
const fmt = new Intl.NumberFormat('en-US');

export function BossWindows({
  bosses,
  spotId,
  canLocate,
  onSpot,
  onEconomy,
  onFought,
  onClose,
}: {
  bosses: Bosses;
  spotId: number | null;
  canLocate: boolean;
  onSpot: (spot: BossSpot) => void;
  onEconomy: (economy: Economy) => void;
  onFought: () => void;
  onClose: () => void;
}) {
  const now = useMinute();
  const [stage, setStage] = useState<Stage>({ at: 'card' });
  const toCard = () => setStage({ at: 'card' });
  const [merging, setMerging] = useState(false);

  /** Straight from the victory: three pieces become one. */
  async function merge() {
    const id = BOSSES[bosses.boss].artifact;
    const artifact = bosses.artifacts.find((a) => a.id === id);
    if (merging || !artifact) return;
    setMerging(true);
    try {
      const r = await mergeArtifact(id, artifact.stars + 1);
      setArtifacts(r.artifacts);
      const after = r.artifacts.find((a) => a.id === id);
      setStage(r.ok && after ? { at: 'merged', artifact: after } : { at: 'merge', error: null });
    } catch (e) {
      setStage({ at: 'merge', error: errorText(e) });
    }
    setMerging(false);
  }

  async function finish(fight: Extract<Stage, { at: 'fight' }>, strikes: Grade[]): Promise<string | null> {
    try {
      const r = await fightBoss(fight.spot.id, fight.here.at, fight.here.accuracyM, strikes, fight.requestId);
      setBosses(r.bosses);
      onEconomy(r.economy);
      // Fought on another phone: that fight is the one that counts.
      const result = r.ok ? r.result : r.reason === 'fought' ? r.bosses.fight : null;
      if (!result) return r.ok ? null : FAILURES[r.reason];
      onFought();
      setStage({ at: 'over', result });
      return null;
    } catch (e) {
      return errorText(e);
    }
  }

  switch (stage.at) {
    case 'practice':
      return <BossFight key="practice" bosses={bosses} practice onFinish={async () => null} onClose={toCard} />;
    case 'fight':
      return <BossFight key={stage.requestId} bosses={bosses} onFinish={(strikes) => finish(stage, strikes)} onClose={toCard} />;
    case 'over':
      return stage.result.won ? (
        <BossWon result={stage.result} bosses={bosses} onMerge={() => void merge()} onClose={onClose} />
      ) : (
        <BossLost result={stage.result} bosses={bosses} onClose={onClose} />
      );
    case 'merge':
      return <ArtifactWindows id={BOSSES[bosses.boss].artifact} bosses={bosses} failed={stage.error} onClose={onClose} />;
    case 'merged':
      return <MergedCard artifact={stage.artifact} onClose={onClose} />;
    case 'card':
      return (
        <BossCard
          bosses={bosses}
          spotId={spotId}
          canLocate={canLocate}
          now={now}
          onSpot={onSpot}
          onFight={(spot, here) => setStage({ at: 'fight', spot, here, requestId: randomUUID() })}
          onPractice={() => {
            tap();
            setStage({ at: 'practice' });
          }}
          onClose={onClose}
        />
      );
  }
}

/** The boss is down: its picture fades back, and the piece it dropped flies into the medallion. */
function BossWon({ result, bosses, onMerge, onClose }: { result: BossResult; bosses: Bosses; onMerge: () => void; onClose: () => void }) {
  const artifact = bosses.artifacts.find((a) => a.id === result.artifact);
  const merge = !!artifact && canMerge(artifact, bosses.rules);
  const name = ARTIFACTS[result.artifact].name;
  return (
    <Celebration
      id={`boss:${bosses.weekend}`}
      title={result.flawless ? 'Flawless!' : 'Victory!'}
      plate={PLATE.won}
      chargeMs={500}
      onBurst={() => celebrate('victory')}
      picture={(m) => (
        <WonPicture m={m} result={result}>
          {artifact && <ArtifactMedal id={artifact.id} pieces={Math.max(1, artifact.pieces)} stars={artifact.stars} size={MEDAL} fly={m.hero} fresh={result.pieces} />}
        </WonPicture>
      )}
      button={merge ? 'Merge the pieces' : 'Continue'}
      onButton={merge ? onMerge : undefined}
      stays={merge}
      later={merge ? 'Later' : undefined}
      onClose={onClose}>
      {(m) => (
        <>
          <Rise m={m}>
            <RuledLine>{`${BOSSES[result.boss].name} beaten`}</RuledLine>
            <Text style={styles.piece}>{result.pieces === 2 ? `Two pieces of the ${name}!` : `A piece of the ${name}`}</Text>
            {artifact && (
              <Text style={styles.gives}>
                {`${artifactLine(artifact, bosses.rules)} · ${artifactGives(artifact.id, artifact.share)}`}
              </Text>
            )}
          </Rise>
          <SectionTitle text="LOOT" />
          <LootTiles m={m} loot={result.reward} />
        </>
      )}
    </Celebration>
  );
}

const MEDAL = 140;
const WON_H = 256;

function WonPicture({ m, result, children }: { m: Moment; result: BossResult; children: ReactNode }) {
  const [x, y] = [m.width / 2, WON_H * 0.46];
  return (
    <View style={{ width: m.width, height: WON_H }}>
      <Animated.Image
        source={BOSS_ART[result.boss]}
        accessibilityIgnoresInvertColors
        style={{
          width: m.width,
          height: m.width / BOSS_RATIO,
          opacity: m.hero.interpolate({ inputRange: [0, 1], outputRange: [1, 0.22], extrapolate: 'clamp' }),
          transform: [{ translateX: m.charge.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: [0, -4, 4, -6, 6, 0] }) }],
        }}
      />
      <Rays m={m} x={x} y={y} size={400} strength={0.7} />
      <View style={{ position: 'absolute', left: x - MEDAL / 2, top: y - MEDAL / 2 }}>{children}</View>
      <Burst m={m} x={x} y={y} size={240} />
    </View>
  );
}

/** It got away: how close it was, what they got for trying, and who comes next. */
function BossLost({ result, bosses, onClose }: { result: BossResult; bosses: Bosses; onClose: () => void }) {
  const width = popupWidth(useWindowDimensions().width);
  useEffect(() => celebrate('defeat'), []);
  return (
    <PopupCard onClose={onClose}>
      <View style={{ width, height: width / BOSS_RATIO - 34 }}>
        <Image source={BOSS_ART[result.boss]} style={{ width, height: width / BOSS_RATIO }} accessibilityIgnoresInvertColors />
      </View>
      <NamePlate text="It got away" />
      <RuledLine>{`${fmt.format(Math.max(1, result.health - result.damage))} health left`}</RuledLine>
      <Versus attack={fmt.format(result.damage)} defense={fmt.format(result.health)} attackColor={UI.bad} attackLabel="You did" defenseLabel="Its health" tone="bad" />
      <SectionTitle text="FOR TRYING" />
      <LootTiles loot={result.reward} />
      <StatusBox text={`Next Saturday: ${BOSSES[bosses.next].name}. ${unitPlural(bosses.nextWeakTo)} hit it half again as hard.`} />
      <MainButton label="Continue" onPress={onClose} />
    </PopupCard>
  );
}

/** Once a weekend, as the map opens: the boss is here, and where. */
export function BossHere({ bosses, onShow, onClose }: { bosses: Bosses; onShow: () => void; onClose: () => void }) {
  const [now] = useState(() => Date.now());
  const info = BOSSES[bosses.boss];
  const spot = bosses.spots[0];
  return (
    <Celebration
      id={`here:${bosses.weekend}`}
      color={UI.ember}
      title={info.name}
      plate={PLATE.danger}
      chargeMs={450}
      onBurst={() => playSound('bossRoar')}
      picture={(m) => (
        <Animated.Image
          source={BOSS_ART[bosses.boss]}
          accessibilityIgnoresInvertColors
          style={{
            width: m.width,
            height: m.width / BOSS_RATIO,
            opacity: m.hero.interpolate({ inputRange: [0, 0.6], outputRange: [0.15, 1], extrapolate: 'clamp' }),
            transform: [{ scale: m.hero.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }],
          }}
        />
      )}
      button="Show me"
      onButton={onShow}
      later="Later"
      onClose={onClose}>
      {(m) => (
        <Rise m={m}>
          <RuledLine>A weekend boss is here</RuledLine>
          {spot && <Text style={styles.gives}>{`${spotName(spot)} · ${distanceText(spot.distanceM)} from home`}</Text>}
          <Text style={lairStyles.tip}>{`${bossWhen(bosses, now)}. Walk to it and beat it for a piece of the ${ARTIFACTS[info.artifact].name}.`}</Text>
        </Rise>
      )}
    </Celebration>
  );
}

const styles = StyleSheet.create({
  piece: { color: UI.goldText, fontFamily: FONT.title, fontSize: 21, fontWeight: '800', textAlign: 'center', marginTop: 8, paddingHorizontal: 18 },
  gives: { color: UI.text, fontSize: 14, lineHeight: 20, fontWeight: '700', textAlign: 'center', marginTop: 4, paddingHorizontal: 18 },
});
