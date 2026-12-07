// The Watchtower's scouts, as overlays on its building screen (plain views, not Modals, so they
// open on top of it): a compass to send a scout in one of 8 directions (each once a week), and a
// scout's report under the scout's painting: the camps they found (now on the map), the mines
// they saw, and their find. ScoutReportPopup shows a report on its own, when a scout comes back.
// docs/scouts.md.

import { type ReactNode, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { CAMP_NAMES } from '@/lib/army';
import { DIRECTIONS, type Direction, type ScoutMission, type Scouts } from '@/lib/scoutsApi';

import { LOOT } from './cache-card';
import { UI } from './theme';

const CREAM = '#F6E7C1';
const GREEN = '#8CE08A';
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
const ART_HEIGHT = 210;
/** The card's widest (styles.card) and the screen margin around it (styles.overlay). */
const CARD_MAX = 380;
const MARGIN = 18;

const weekday = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short' });

const km = (m: number) => `${(m / 1000).toFixed(1)} km`;
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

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

function Overlay({ children, onClose, flush }: { children: ReactNode; onClose: () => void; flush?: boolean }) {
  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
      <View style={[styles.card, flush && styles.cardFlush]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={8} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
        {children}
      </View>
    </View>
  );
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
    <Overlay onClose={onClose}>
      <Text style={styles.title} accessibilityRole="header">
        Send a scout
      </Text>
      <Text style={styles.sub}>
        {`${home} of ${scouts.total} scout${scouts.total === 1 ? '' : 's'} home · ${fmt.format(scouts.costGold)} gold each`}
      </Text>
      <Text style={styles.body}>
        {`A scout walks ${km(scouts.rangeM)} into the Mist and back (${scouts.tripMinutes} min) and reports the camps and mines in that direction, and whatever they find on the way. Each direction once a week: nothing new turns up sooner. Some scouts never come back.`}
      </Text>

      <View style={styles.compass}>
        <View style={styles.rose}>
          <Text style={styles.roseText}>✦</Text>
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
                { left: 100 + 78 * Math.sin(a) - 26, top: 100 - 78 * Math.cos(a) - 26 },
                off && styles.dirOff,
                pressed && styles.pressed,
              ]}>
              <Text style={[styles.dirText, off && styles.dirTextOff]}>{d}</Text>
              {until && <Text style={styles.dirUntil}>{weekday(until)}</Text>}
            </Pressable>
          );
        })}
      </View>
      {used.length > 0 && used.length < DIRECTIONS.length && (
        <Text style={styles.usedLine}>Grey directions were scouted this week; each opens again on the day shown.</Text>
      )}
      {(message ?? why) && <Text style={styles.why}>{message ?? why}</Text>}
    </Overlay>
  );
}

/** A scout's report, under the scout's painting. */
export function ScoutReportView({ mission, onClose, footer }: { mission: ScoutMission; onClose: () => void; footer?: ReactNode }) {
  const r = mission.result;
  const { width } = useWindowDimensions();
  const artWidth = Math.min(CARD_MAX, width - 2 * MARGIN);
  return (
    <Overlay onClose={onClose} flush>
      <View style={styles.banner}>
        <Image
          source={SCOUT_ART}
          style={[styles.bannerArt, { width: artWidth, height: Math.round(artWidth * ART_RATIO), top: -Math.round(artWidth * 0.06) }]}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
        {r?.lost && <View style={styles.bannerLost} />}
        <View style={styles.bannerFade} />
      </View>
      <View style={styles.reportBody}>
      <Text style={styles.title} accessibilityRole="header">
        {r?.lost ? 'Lost in the Mist' : `Report from the ${DIRECTION_NAMES[mission.direction]}`}
      </Text>
      <Text style={styles.sub}>{`Back at ${time(mission.returnAt)} · ${km(mission.rangeM)} out`}</Text>
      {!r ? (
        <Text style={styles.body}>The scout is still out.</Text>
      ) : r.lost ? (
        <Text style={styles.body}>Your scout walked into the Mist and never came back. No report, no find.</Text>
      ) : (
        <>
          <Text style={styles.section}>CAMPS</Text>
          {r.camps.length === 0 ? (
            <Text style={styles.line}>No camps that way.</Text>
          ) : (
            r.camps.map((c) => (
              <Text key={c.id} style={[styles.line, { color: GREEN }]}>{`${CAMP_NAMES[c.kind]}, ${km(c.distanceM)} out · now on your map`}</Text>
            ))
          )}
          <Text style={styles.section}>MINES</Text>
          {r.mines.length === 0 ? (
            <Text style={styles.line}>No mines that way.</Text>
          ) : (
            r.mines.map((m, i) => (
              <Text key={i} style={styles.line}>{`${MINE_NAMES[m.subtype] ?? 'Mine'}${m.name ? ` “${m.name}”` : ''}, ${km(m.distanceM)} out`}</Text>
            ))
          )}
          {r.found && (
            <>
              <Text style={styles.section}>FOUND ON THE WAY</Text>
              <View style={styles.loot}>
                <View style={styles.tile}>
                  <Image source={LOOT.gold.icon} style={styles.lootIcon} />
                  <Text style={styles.amount}>{`+${fmt.format(r.found.gold)}`}</Text>
                </View>
                {r.found.crystal > 0 && (
                  <View style={styles.tile}>
                    <Image source={LOOT.crystal.icon} style={styles.lootIcon} />
                    <Text style={styles.amount}>{`+${r.found.crystal}`}</Text>
                  </View>
                )}
              </View>
            </>
          )}
        </>
      )}
      {footer}
      </View>
    </Overlay>
  );
}

/** A report on its own, over whatever screen is open: shown once when a scout comes back. */
export function ScoutReportPopup({ mission, onClose }: { mission: ScoutMission; onClose: () => void }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <ScoutReportView
        mission={mission}
        onClose={onClose}
        footer={
          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
            <Text style={styles.buttonText}>{mission.result?.lost ? 'Farewell, friend' : 'Well done'}</Text>
          </Pressable>
        }
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 18 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6,8,18,0.66)' },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: UI.goldLine,
    backgroundColor: '#141A33',
    paddingTop: 18,
    paddingBottom: 20,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  close: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(20,26,51,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255,226,154,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  closeText: { color: UI.text, fontSize: 15, fontWeight: '700' },
  cardFlush: { paddingTop: 0, paddingHorizontal: 0, overflow: 'hidden' },
  banner: { alignSelf: 'stretch', height: ART_HEIGHT, overflow: 'hidden' },
  bannerArt: { position: 'absolute', left: 0 },
  // A lost scout's painting sinks into the Mist.
  bannerLost: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(200,200,220,0.55)' },
  bannerFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 36, backgroundColor: 'rgba(20,26,51,0.6)' },
  reportBody: { alignSelf: 'stretch', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12 },
  button: {
    alignSelf: 'stretch',
    marginTop: 16,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#E8C46A',
    backgroundColor: '#2563C9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: UI.text, fontSize: 17, fontWeight: '900' },
  dirUntil: { color: '#9EA3B8', fontSize: 9, fontWeight: '800', marginTop: -2 },
  usedLine: { color: UI.muted, fontSize: 12, textAlign: 'center', marginTop: 8 },
  pressed: { opacity: 0.7 },
  title: { color: CREAM, fontSize: 22, fontWeight: '900', textAlign: 'center', paddingHorizontal: 30 },
  sub: { color: UI.gold, fontSize: 13, fontWeight: '800', marginTop: 4, textAlign: 'center' },
  body: { color: UI.muted, fontSize: 13, textAlign: 'center', marginTop: 10 },
  compass: { width: 200, height: 200, marginTop: 14 },
  rose: {
    position: 'absolute',
    left: 70,
    top: 70,
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: UI.goldLine,
    backgroundColor: '#22305A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roseText: { color: UI.gold, fontSize: 26 },
  dir: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: '#E8C46A',
    backgroundColor: '#2563C9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dirOff: { backgroundColor: '#2F3550', borderColor: '#5B5F78' },
  dirText: { color: UI.text, fontSize: 15, fontWeight: '900' },
  dirTextOff: { color: '#9EA3B8' },
  why: { color: UI.text, fontSize: 13, fontWeight: '700', textAlign: 'center', marginTop: 12 },
  section: { color: UI.gold, fontSize: 12, fontWeight: '800', letterSpacing: 2, marginTop: 14 },
  line: { color: UI.text, fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 4 },
  loot: { flexDirection: 'row', gap: 8, marginTop: 8 },
  tile: {
    width: 64,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.7)',
    backgroundColor: '#0F1530',
  },
  lootIcon: { width: 42, height: 42 },
  amount: { color: CREAM, fontSize: 14, fontWeight: '900' },
});
