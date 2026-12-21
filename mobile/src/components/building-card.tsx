// The card for a mine on the map (components/mine-card.tsx), in the cards' shared frame: the mine's
// painting in a meadow, its name and level on a plate, what it makes, what upgrading costs against
// what the player has, and Upgrade. The meadow is the kingdom painting's own lower right corner.

import { Image, type ImageSourcePropType, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { SCENE } from '@/lib/kingdomScene';
import type { Resources } from '@/lib/rules.generated';

import { RESOURCES } from './game-hud';
import { LAIR_ART, LAIR_NAVY, lairStyles, MainButton, NamePlate, PLATE, PopupCard, popupWidth, RuledLine, SectionTitle } from './lair-ui';
import { FONT, UI } from './theme';

const SCENE_IMAGE = require('@/assets/kingdom/scene.jpg');
/** Trees and meadow in the painting's lower right: the backdrop for mines out in the city. */
const WILDS = { x: 820, y: 1600 };
/** Steps of a soft fade to the card's color at the bottom of the art (no gradient library). */
const FADE_STEPS = [0.06, 0.12, 0.2, 0.3, 0.42, 0.56, 0.7];
/** How much of the painting (in its pixels) the art panel shows across. */
const BACKDROP_SPAN = 360;

export type CardAction = { label: string; onPress: () => void; disabled: boolean };

const fmt = new Intl.NumberFormat('en-US');

export function BuildingCard({
  onClose,
  title,
  levelLine,
  description,
  art,
  cost,
  balances,
  xp,
  yields,
  action,
  message,
  hint,
}: {
  onClose: () => void;
  title: string;
  /** "Yours · Lv 2 → Lv 3", "Under the Mist"… */
  levelLine: string;
  description: string;
  /** Its painting, standing in the meadow. */
  art: ImageSourcePropType;
  cost?: Partial<Resources>;
  balances?: Resources;
  xp?: number;
  /** What it gives: "+3 stone a day". */
  yields: { icon: ImageSourcePropType | null; text: string };
  action: CardAction;
  /** What came of the last tap on the button. */
  message?: string | null;
  hint: string | null;
}) {
  const width = popupWidth(useWindowDimensions().width);
  const artH = Math.round(width * 0.62);
  const costItems = cost ? RESOURCES.filter((r) => (cost[r.key] ?? 0) > 0) : [];

  return (
    <PopupCard onClose={onClose}>
      <View style={[styles.stage, { height: artH }]}>
        <Meadow width={width} height={artH} />
        <Image source={art} style={[styles.art, { width: width * 0.66, height: artH * 0.82 }]} resizeMode="contain" />
      </View>
      <NamePlate text={title} color={PLATE.info} />
      <RuledLine>{levelLine}</RuledLine>
      <Text style={lairStyles.blurb}>{description}</Text>

      <View style={styles.yields} accessible accessibilityLabel={`Produces ${yields.text}`}>
        {yields.icon && <Image source={yields.icon} style={styles.yieldIcon} />}
        <Text style={styles.yieldText}>{yields.text}</Text>
      </View>

      {costItems.length > 0 && (
        <>
          <SectionTitle text="NEXT LEVEL" />
          <View style={styles.costs}>
            {costItems.map((r) => {
              const amount = cost?.[r.key] ?? 0;
              const short = balances ? balances[r.key] < amount : false;
              return (
                <View key={r.key} style={[styles.cost, short && styles.costShort]} accessible accessibilityLabel={`Costs ${fmt.format(amount)} ${r.label.toLowerCase()}`}>
                  <Image source={r.icon} style={styles.costIcon} />
                  <Text style={[styles.costText, short && styles.short]} numberOfLines={1} adjustsFontSizeToFit>
                    {fmt.format(amount)}
                  </Text>
                </View>
              );
            })}
            {!!xp && (
              <View style={styles.cost} accessible accessibilityLabel={`Gives ${xp} XP`}>
                <Image source={LAIR_ART.xp} style={styles.xpIcon} />
                <Text style={styles.costText}>{`+${fmt.format(xp)}`}</Text>
              </View>
            )}
          </View>
        </>
      )}

      <MainButton label={action.label} onPress={action.onPress} disabled={action.disabled} />
      {message && (
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {message}
        </Text>
      )}
      {hint && <Text style={lairStyles.tip}>{hint}</Text>}
    </PopupCard>
  );
}

/** The meadow, softly blurred, darkening into the card at its foot. */
function Meadow({ width, height }: { width: number; height: number }) {
  const z = width / BACKDROP_SPAN;
  const w = SCENE.width * z;
  const h = SCENE.height * z;
  // Center on the spot, a little below the middle, without showing past the painting's edges.
  const left = Math.min(0, Math.max(width - w, width / 2 - WILDS.x * z));
  const top = Math.min(0, Math.max(height - h, height * 0.55 - WILDS.y * z));
  return (
    <>
      <Image source={SCENE_IMAGE} style={{ position: 'absolute', left, top, width: w, height: h }} blurRadius={3} />
      <View style={styles.shade} />
      {FADE_STEPS.map((opacity, i) => (
        <View key={i} style={[styles.fadeStep, { top: `${55 + i * 6.5}%`, opacity }]} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  stage: { overflow: 'hidden' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: UI.well, opacity: 0.25 },
  fadeStep: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: LAIR_NAVY },
  // Clear of the name plate, which reaches up over the picture's foot.
  art: { position: 'absolute', bottom: 24, alignSelf: 'center' },
  yields: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: 'rgba(232,178,58,0.14)',
  },
  yieldIcon: { width: 30, height: 30 },
  yieldText: { color: UI.goldText, fontSize: 15, fontWeight: '800', flexShrink: 1 },
  costs: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 10, paddingHorizontal: 10 },
  cost: {
    width: 72,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(6,18,34,0.85)',
  },
  costShort: { borderColor: UI.bad },
  costIcon: { width: 46, height: 46 },
  xpIcon: { width: 52, height: 46 },
  costText: { color: UI.cream, fontFamily: FONT.title, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 2 },
  short: { color: UI.bad },
  message: { color: UI.text, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 10, paddingHorizontal: 18 },
});
