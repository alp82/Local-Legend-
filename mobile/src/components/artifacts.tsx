// The artifacts the weekend bosses leave (docs/bosses.md): the shelf on the Ruler screen, one
// artifact's card, and the moment three pieces become one. What they give counts everywhere by
// itself; the only thing to do with them is merge.

import { type ReactNode, useEffect, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { setArtifacts, useBosses } from '@/hooks/use-bosses';
import { type Artifact, type ArtifactId, type Bosses, mergeArtifact } from '@/lib/bossApi';
import { ARTIFACTS, artifactGives, artifactLine, BOSSES, bossStatus, bossWhen, canMerge, shareMerged } from '@/lib/bosses';
import { errorText } from '@/lib/errors';
import { playSound, tap } from '@/lib/feedback';

import { ARTIFACT_ART, ArtifactMedal, PIECE_FROM } from './boss-art';
import { SceneBehind } from './card-scene';
import { Burst, Celebration, type Moment, Rays, Rise, SHINE } from './celebration';
import { lairStyles, MainButton, NamePlate, PLATE, popupWidth, PopupCard, RuledLine, SectionTitle, StatusBox } from './lair-ui';
import { FONT, UI } from './theme';

/** The four medallions in a row; a tap opens one. */
export function ArtifactShelf() {
  const { bosses } = useBosses();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState<ArtifactId | null>(null);
  if (!bosses) return null;
  const found = bosses.artifacts.some((a) => a.pieces > 0 || a.stars > 0);
  // Four in the card's inside, with their gaps.
  const size = Math.min(76, Math.floor((width - 24 - 28 - 3 * 8) / 4));
  return (
    <>
      {!found && <Text style={styles.shelfLine}>Beat a weekend boss to find the first piece.</Text>}
      <View style={styles.shelf}>
        {bosses.artifacts.map((a) => {
          const ready = canMerge(a, bosses.rules);
          // A merged one shows what it gives; its stars are on the medallion.
          const line = a.stars > 0 && !ready ? `+${Math.round(a.share * 100)}%` : artifactLine(a, bosses.rules);
          return (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              accessibilityLabel={`${ARTIFACTS[a.id].name}: ${a.stars > 0 ? `${a.stars} star${a.stars === 1 ? '' : 's'}, ` : ''}${artifactLine(a, bosses.rules)}`}
              onPress={() => setOpen(a.id)}
              style={({ pressed }) => [styles.slot, pressed && styles.pressed]}>
              <ArtifactMedal id={a.id} pieces={a.pieces} stars={a.stars} size={size} />
              <Text style={styles.slotName} numberOfLines={2}>
                {ARTIFACTS[a.id].name}
              </Text>
              <Text style={[styles.slotLine, (ready || a.stars > 0) && styles.slotReady]} numberOfLines={2}>
                {line}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {open && <ArtifactWindows id={open} bosses={bosses} onClose={() => setOpen(null)} />}
    </>
  );
}

/** One artifact's card, and its merge. `failed` says why a merge started elsewhere didn't happen. */
export function ArtifactWindows({ id, bosses, failed = null, onClose }: { id: ArtifactId; bosses: Bosses; failed?: string | null; onClose: () => void }) {
  const [now] = useState(() => Date.now());
  const artifact = bosses.artifacts.find((a) => a.id === id);
  const [merged, setMerged] = useState<Artifact | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(failed);
  if (!artifact) return null;

  async function merge(a: Artifact) {
    tap();
    setBusy(true);
    setError(null);
    try {
      const r = await mergeArtifact(a.id, a.stars + 1);
      const after = r.artifacts.find((x) => x.id === a.id);
      setArtifacts(r.artifacts);
      if (r.ok && after) setMerged(after);
      else setError('You need three pieces to merge.');
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  if (merged) return <MergedCard artifact={merged} onClose={onClose} />;
  const ready = canMerge(artifact, bosses.rules);
  return (
    <ArtifactCard artifact={artifact} bosses={bosses} now={now} onClose={onClose}>
      {ready ? (
        <>
          <StatusBox good text={`Merged: ${artifactGives(id, shareMerged(artifact, bosses.rules))}.`} />
          <MainButton label="Merge the pieces" busy={busy} onPress={() => void merge(artifact)} />
          {error && <Text style={lairStyles.message}>{error}</Text>}
        </>
      ) : (
        <MainButton label="OK" onPress={onClose} />
      )}
    </ArtifactCard>
  );
}

function ArtifactCard({ artifact: a, bosses, now, onClose, children }: { artifact: Artifact; bosses: Bosses; now: number; onClose: () => void; children: ReactNode }) {
  const width = popupWidth(useWindowDimensions().width);
  const { rules } = bosses;
  const boss = BOSSES[a.boss];
  const top = a.stars >= rules.maxStars;
  const coming =
    bosses.boss === a.boss && !['won', 'lost'].includes(bossStatus(bosses, now)) ? `${bossWhen(bosses, now)}.` : bosses.next === a.boss ? 'Comes the weekend after this one.' : null;
  return (
    <PopupCard onClose={onClose}>
      <View style={[styles.stage, { width }]}>
        <SceneBehind scene="night" />
        <Image source={SHINE.glow} style={styles.stageGlow} />
        <ArtifactMedal id={a.id} pieces={a.pieces} stars={a.stars} size={168} />
      </View>
      <NamePlate text={ARTIFACTS[a.id].name} color={a.stars > 0 ? PLATE.gold : PLATE.info} />
      <RuledLine>{a.stars > 0 && !top ? `${artifactLine(a, rules)} for the next star` : artifactLine(a, rules)}</RuledLine>
      {a.share > 0 ? <Text style={styles.gives}>{artifactGives(a.id, a.share)}</Text> : <Text style={lairStyles.blurb}>{`Each piece: ${artifactGives(a.id, a.each)}`}</Text>}
      {!top && (
        <>
          <SectionTitle text="HOW TO GET IT" />
          <Text style={styles.how}>{`Beat the ${boss.name} for a piece. Land only perfect strikes and you get two. ${coming ?? ''}`.trim()}</Text>
          {!canMerge(a, rules) && (
            <Text style={styles.how}>{`Merge ${rules.mergePieces} pieces: ${artifactGives(a.id, a.great[a.stars])}.`}</Text>
          )}
        </>
      )}
      {children}
    </PopupCard>
  );
}

/** Three pieces drawing together, then the merged medallion in a burst of light. */
export function MergedCard({ artifact: a, onClose }: { artifact: Artifact; onClose: () => void }) {
  // The sound builds up with the pieces, and rings out at the burst.
  useEffect(() => {
    playSound('merge');
  }, []);
  return (
    <Celebration
      id={`merge:${a.id}:${a.stars}`}
      title={ARTIFACTS[a.id].name}
      plate={PLATE.gold}
      chargeMs={950}
      onBurst={tap}
      picture={(m) => <Merging m={m} id={a.id} stars={a.stars} />}
      button="Continue"
      onClose={onClose}>
      {(m) => (
        <Rise m={m}>
          <RuledLine>{a.stars === 1 ? 'The pieces are one again' : `Now with ${a.stars} stars`}</RuledLine>
          <Text style={styles.gives}>{artifactGives(a.id, a.share)}</Text>
          <Text style={lairStyles.tip}>It works by itself from now on.</Text>
        </Rise>
      )}
    </Celebration>
  );
}

const STAGE_H = 290;
const MEDAL = 190;

function Merging({ m, id, stars }: { m: Moment; id: ArtifactId; stars: number }) {
  const art = ARTIFACT_ART[id];
  const at = { position: 'absolute' as const, left: (m.width - MEDAL) / 2, top: 34, width: MEDAL, height: MEDAL };
  const [x, y] = [m.width / 2, 34 + MEDAL / 2];
  return (
    <View style={{ width: m.width, height: STAGE_H }}>
      <SceneBehind scene="night" />
      <Rays m={m} x={x} y={y} size={420} strength={0.85} />
      {art.pieces.map((source, i) => {
        const [dx, dy] = PIECE_FROM[i];
        const far = (d: number) => m.charge.interpolate({ inputRange: [0, 0.75, 1], outputRange: [d * MEDAL * 0.34, d * MEDAL * 0.12, 0] });
        return (
          <Animated.Image
            key={i}
            source={source}
            accessibilityIgnoresInvertColors
            style={[
              at,
              {
                opacity: m.hero.interpolate({ inputRange: [0, 0.15], outputRange: [1, 0], extrapolate: 'clamp' }),
                transform: [
                  { translateX: far(dx) },
                  { translateY: far(dy) },
                  { rotate: m.charge.interpolate({ inputRange: [0, 0.3, 0.6, 1], outputRange: ['0deg', '-5deg', '5deg', '0deg'] }) },
                ],
              },
            ]}
          />
        );
      })}
      <Animated.View
        style={[
          at,
          {
            opacity: m.hero.interpolate({ inputRange: [0, 0.2], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [{ scale: m.hero.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
          },
        ]}>
        <ArtifactMedal id={id} pieces={0} stars={stars} size={MEDAL} />
      </Animated.View>
      <Burst m={m} x={x} y={y} size={280} />
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.75 },
  shelf: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  shelfLine: { color: UI.text, fontSize: 13, lineHeight: 18 },
  slot: { flex: 1, alignItems: 'center', gap: 3 },
  slotName: { color: UI.cream, fontFamily: FONT.title, fontSize: 13, fontWeight: '700', textAlign: 'center', lineHeight: 16 },
  slotLine: { color: UI.muted, fontSize: 11, fontWeight: '600', textAlign: 'center', lineHeight: 14 },
  slotReady: { color: UI.goldText, fontWeight: '800' },

  stage: { height: 236, alignItems: 'center', justifyContent: 'center', paddingBottom: 14 },
  stageGlow: { position: 'absolute', width: 300, height: 300, opacity: 0.35 },
  gives: { color: UI.goldText, fontFamily: FONT.title, fontSize: 19, fontWeight: '800', textAlign: 'center', lineHeight: 25, marginTop: 10, paddingHorizontal: 22 },
  how: { color: UI.text, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 8, paddingHorizontal: 22 },
});
