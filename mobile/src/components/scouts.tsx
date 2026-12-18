// The Watchtower's scouts, as cards on its building screen (plain views, not Modals, so they
// open on top of it): a compass to send a scout in one of 8 directions (each once a week), and a
// scout's report under the scout's painting: the lairs they found (now on the map), the mines
// they saw, and their find. ScoutReportPopup shows a report on its own, when a scout comes back.
// docs/scouts.md.

import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { CAMP_NAMES } from '@/lib/army';
import { DIRECTIONS, type Direction, type ScoutMission, type Scouts } from '@/lib/scoutsApi';

import { LootTiles } from './celebration';
import { Medallion } from './dialog-card';
import { lairStyles, MainButton, NamePlate, PLATE, PopupCardView, popupWidth, RuledLine, SectionTitle } from './lair-ui';
import { FONT, UI } from './theme';

const COMPASS = require('@/assets/ui/icon-compass.png');
const fmt = new Intl.NumberFormat('en-US');

export const DIRECTION_NAMES: Record<Direction, string> = {
  N: 'north',
  NE: 'northeast',
  E: 'east',
  SE: 'southeast',
  S: 'south',
  SW: 'southwest',
  W: 'west',
  NW: 'northwest',
};

const MINE_NAMES: Record<string, string> = { gold_mine: 'Gold Mine', quarry: 'Quarry', sawmill: 'Sawmill' };

/** The scout crouched on a rock above the Mist, the castle on the hill behind. */
const SCOUT_ART = require('@/assets/scouts/scout-report.webp');
/** The painting's shape (1199 × 1312); the report shows its top part: the scout's face and the castle. */
const ART_RATIO = 1312 / 1199;
const ART_HEIGHT = 220;

const weekday = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short' });

const km = (m: number) => `${(m / 1000).toFixed(1)} km`;
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** One line on what a report found, for the Watchtower's rows. */
export function reportLine(m: ScoutMission): string {
  const r = m.result;
  if (!r) return 'On the way back';
  if (r.lost) return 'Lost in the Mist';
  const parts = [];
  if (r.camps.length > 0) parts.push(r.camps.map((c) => CAMP_NAMES[c.kind]).join(', '));
  if (r.mines.length > 0) parts.push(`${r.mines.length} mine${r.mines.length === 1 ? '' : 's'}`);
  if (r.found) parts.push(`${fmt.format(r.found.gold)} gold${r.found.crystal > 0 ? ` + ${r.found.crystal} crystal` : ''}`);
  return parts.join(' · ') || 'Nothing but Mist';
}

/** The compass: pick a direction to send a scout. */
export function ScoutSend({
  scouts,
  gold,
  busy,
  onSend,
  onClose,
}: {
  scouts: Scouts;
  gold: number;
  busy: boolean;
  /** Sends a scout; resolves with a line to show, or null when sent. */
  onSend: (direction: Direction) => Promise<string | null>;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const [message, setMessage] = useState<string | null>(null);
  const home = scouts.total - scouts.out;
  const short = gold < scouts.costGold;
  const blocked = busy || home < 1 || short;
  let why: string | null = null;
  const scouted = scouts.scouted ?? {};
  const used = DIRECTIONS.filter((d) => scouted[d]);
  if (home < 1) why = `Every scout is out. The next is back at ${scouts.missions[0] ? time(scouts.missions[0].returnAt) : 'soon'}.`;
  else if (short) why = `Hiring a scout takes ${fmt.format(scouts.costGold)} gold.`;
  else if (used.length === DIRECTIONS.length) why = 'Every direction was scouted this week.';

  return (
    <PopupCardView onClose={onClose}>
      <Medallion tone="calm" kicker="Watchtower" icon={COMPASS} width={popupWidth(width)} />
      <NamePlate text="Send a scout" color={PLATE.proud} />
      <RuledLine>{`${home} of ${scouts.total} home · ${fmt.format(scouts.costGold)} gold each`}</RuledLine>
      <Text style={lairStyles.blurb}>
        {`A scout walks ${km(scouts.rangeM)} into the Mist and back in ${scouts.tripMinutes} min, and reports the lairs and mines that way. Some never come back.`}
      </Text>

      <SectionTitle text="WHICH WAY?" />

      <View style={styles.compass}>
        <View style={styles.rose}>
          <Image source={COMPASS} style={styles.roseIcon} />
        </View>
        {DIRECTIONS.map((d, i) => {
          const a = (i * Math.PI) / 4;
          const until = scouted[d];
          const off = blocked || !!until;
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityLabel={until ? `${DIRECTION_NAMES[d]}: scouted this week, open again ${weekday(until)}` : `Send a scout ${DIRECTION_NAMES[d]}`}
              accessibilityState={{ disabled: off }}
              disabled={off}
              onPress={async () => setMessage(await onSend(d))}
              style={({ pressed }) => [
                styles.dir,
                { left: 104 + 78 * Math.sin(a) - 26, top: 104 - 78 * Math.cos(a) - 26 },
                off && styles.dirOff,
                pressed && styles.dirPressed,
              ]}>
              <Text style={[styles.dirText, off && styles.dirTextOff]}>{d}</Text>
              {until && <Text style={styles.dirUntil}>{weekday(until)}</Text>}
            </Pressable>
          );
        })}
      </View>
      <Text style={lairStyles.tip}>
        {used.length > 0 && used.length < DIRECTIONS.length
          ? 'Each way once a week. The grey ones open again on the day shown.'
          : 'Each way once a week: nothing new turns up sooner.'}
      </Text>
      {(message ?? why) && <Text style={lairStyles.message}>{message ?? why}</Text>}
    </PopupCardView>
  );
}

/** A scout's report, under the scout's painting. */
export function ScoutReportView({ mission, onClose }: { mission: ScoutMission; onClose: () => void }) {
  const r = mission.result;
  const artWidth = popupWidth(useWindowDimensions().width);
  const way = DIRECTION_NAMES[mission.direction];
  return (
    <PopupCardView onClose={onClose}>
      <View style={styles.banner}>
        <Image
          source={SCOUT_ART}
          style={[styles.bannerArt, { width: artWidth, height: Math.round(artWidth * ART_RATIO), top: -Math.round(artWidth * 0.06) }]}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
        {r?.lost && <View style={styles.bannerLost} />}
      </View>
      <NamePlate text={r?.lost ? 'Lost in the Mist' : 'Scout’s report'} color={r?.lost ? PLATE.danger : PLATE.proud} />
      <RuledLine>{`${r?.lost ? 'To' : 'From'} the ${way} · back ${time(mission.returnAt)}`}</RuledLine>
      {!r ? (
        <Text style={lairStyles.blurb}>The scout is still out.</Text>
      ) : r.lost ? (
        <Text style={lairStyles.blurb}>Your scout walked into the Mist and never came back. No report, no find.</Text>
      ) : (
        <>
          <SectionTitle text="LAIRS" />
          {r.camps.length === 0 ? (
            <Text style={styles.line}>No lairs that way.</Text>
          ) : (
            r.camps.map((c) => (
              <Text key={c.id} style={[styles.line, styles.found]}>{`${CAMP_NAMES[c.kind]}, ${km(c.distanceM)} out · now on your map`}</Text>
            ))
          )}
          <SectionTitle text="MINES" />
          {r.mines.length === 0 ? (
            <Text style={styles.line}>No mines that way.</Text>
          ) : (
            r.mines.map((m, i) => (
              <Text key={i} style={styles.line}>{`${MINE_NAMES[m.subtype] ?? 'Mine'}${m.name ? ` “${m.name}”` : ''}, ${km(m.distanceM)} out`}</Text>
            ))
          )}
          {r.found && (
            <>
              <SectionTitle text="FOUND ON THE WAY" />
              <LootTiles loot={{ gold: r.found.gold, crystal: r.found.crystal, xp: 0 }} />
            </>
          )}
        </>
      )}
      <MainButton label={r?.lost ? 'Farewell, friend' : 'Well done'} onPress={onClose} />
    </PopupCardView>
  );
}

/** A report on its own, over whatever screen is open: shown once when a scout comes back. */
export function ScoutReportPopup({ mission, onClose }: { mission: ScoutMission; onClose: () => void }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <ScoutReportView mission={mission} onClose={onClose} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  banner: { height: ART_HEIGHT, overflow: 'hidden' },
  bannerArt: { position: 'absolute', left: 0 },
  // A lost scout's painting sinks into the Mist.
  bannerLost: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(200,200,220,0.55)' },
  compass: { alignSelf: 'center', width: 208, height: 208, marginTop: 12 },
  rose: {
    position: 'absolute',
    left: 74,
    top: 74,
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.well,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roseIcon: { width: 44, height: 44 },
  dir: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: UI.goldText,
    backgroundColor: UI.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dirOff: { backgroundColor: UI.raised, borderColor: UI.faint },
  dirPressed: { backgroundColor: UI.actionPressed },
  dirText: { color: UI.cream, fontFamily: FONT.title, fontSize: 17, fontWeight: '800' },
  dirTextOff: { color: UI.muted },
  dirUntil: { color: UI.muted, fontSize: 10, fontWeight: '800', marginTop: -2 },
  line: { color: UI.text, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 6, paddingHorizontal: 18 },
  found: { color: UI.good },
});
