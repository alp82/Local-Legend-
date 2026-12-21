// The castle's panel, once the player's castle is tapped on the map (or its button, which flies
// there): what it can do from here, as a row of picture buttons, so it stays low and the castle
// stays in view above it. A scout needs the Watchtower; Scry, Ward and the beacon need the Mage
// Guild and the Order of the Dawn. What isn't built yet isn't shown. Each one goes on to a card of
// its own, or waits for a tap on the map. It's the one place on the map for all of them.

import { useState } from 'react';
import { ActivityIndicator, Image, type ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';

import { MAP_POWER_TEXT, type MapPower } from '@/lib/powers';

import { MapPanel } from './map-panel';
import { RADIUS, UI } from './theme';

const ICONS = {
  scout: require('@/assets/ui/icon-compass.png'),
  reclaim: require('@/assets/ui/icon-flag.png'),
  spell: require('@/assets/ui/icon-mist.png'),
  move: require('@/assets/ui/icon-castle.png'),
};

export function CastleCard({
  line,
  scouting,
  powers,
  onScout,
  onReclaim,
  onPower,
  onMove,
  onClose,
}: {
  /** What's going on, like a scout on the way. */
  line?: string;
  /** The scouts are loading, after a tap on theirs. */
  scouting: boolean;
  /** Scry, Ward and the beacon, the ones the player has. */
  powers: MapPower[];
  /** Without a Watchtower, or an army, there's none. */
  onScout?: () => void;
  onReclaim?: () => void;
  onPower: (power: MapPower) => void;
  onMove: () => void;
  onClose: () => void;
}) {
  const [casting, setCasting] = useState(false);
  const spells = powers.map((p) => {
    const { label, glyph, cost } = MAP_POWER_TEXT[p];
    return <Tile key={p} label={label} glyph={glyph} note={cost} onPress={() => onPower(p)} />;
  });
  if (casting) {
    // The ✕ goes back a step.
    return (
      <MapPanel title="Cast a spell" onClose={() => setCasting(false)}>
        <View style={styles.tiles}>{spells}</View>
      </MapPanel>
    );
  }
  return (
    <MapPanel title="Your castle" line={line} onClose={onClose}>
      <View style={styles.tiles}>
        {onScout && <Tile label="Send a scout" icon={ICONS.scout} busy={scouting} onPress={onScout} />}
        {onReclaim && <Tile label="Reclaim land" icon={ICONS.reclaim} onPress={onReclaim} />}
        {/* With only one, there's nothing to choose. */}
        {spells.length > 1 ? <Tile label="Cast a spell" icon={ICONS.spell} onPress={() => setCasting(true)} /> : spells}
        <Tile label="Move castle" icon={ICONS.move} onPress={onMove} />
      </View>
    </MapPanel>
  );
}

/** A picture over a word or two. */
function Tile({
  label,
  icon,
  glyph,
  note,
  busy,
  onPress,
}: {
  label: string;
  icon?: ImageSourcePropType;
  /** In the picture's place. */
  glyph?: string;
  /** What it costs. */
  note?: string;
  busy?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={note ? `${label}, ${note}` : label}
      accessibilityState={{ busy: !!busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
      <View style={styles.picture}>
        {busy ? <ActivityIndicator color={UI.cream} /> : icon ? <Image source={icon} style={styles.icon} /> : <Text style={styles.glyph}>{glyph}</Text>}
      </View>
      <Text style={styles.label} numberOfLines={2}>
        {label}
      </Text>
      {note && (
        <Text style={styles.note} numberOfLines={2}>
          {note}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: 8 },
  tile: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
    paddingTop: 10,
    paddingBottom: 9,
    borderRadius: RADIUS.box,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: UI.raised,
  },
  pressed: { opacity: 0.75 },
  picture: { height: 34, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 34, height: 34 },
  glyph: { fontSize: 26, lineHeight: 34 },
  label: { color: UI.cream, fontSize: 13, lineHeight: 17, fontWeight: '700', textAlign: 'center' },
  note: { color: UI.muted, fontSize: 12, lineHeight: 15, textAlign: 'center', marginTop: -4 },
});
