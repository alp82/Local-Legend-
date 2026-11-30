// Units as rows: a small card, the name, what you have and whether you can recruit. Tapping a
// row opens the unit's card (components/unit-view.tsx). The Barracks lists the units it
// trains; the Army tab lists them all.

import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Kingdom } from '@/lib/kingdomApi';
import { rules, type UnitId } from '@/lib/rules.generated';
import { garrisonOf, isRecruitable, UNIT_INFO, unitStatus } from '@/lib/units';

import { UI } from './theme';
import { PLAIN_GLYPH, UNIT_CARD_ART } from './unit-card';

function statusLine(unit: UnitId, kingdom: Kingdom) {
  const s = unitStatus(unit, kingdom);
  if (s.kind === 'ready') {
    const available = isRecruitable(unit) ? (kingdom.recruits[unit]?.available ?? 0) : 0;
    return `${garrisonOf(unit, kingdom)} in garrison · ${available} ready to recruit`;
  }
  if (s.kind === 'locked') return `${s.building} level ${s.level} needed`;
  return `${s.building} level ${s.level} · coming soon`;
}

export function UnitRows({ units, kingdom, onOpen }: { units: UnitId[]; kingdom: Kingdom; onOpen: (unit: UnitId) => void }) {
  return (
    <View style={styles.list}>
      {units.map((id) => {
        const art = UNIT_CARD_ART[id];
        const ready = unitStatus(id, kingdom).kind === 'ready';
        return (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityLabel={`${rules.units[id].name}: ${statusLine(id, kingdom)}`}
            onPress={() => onOpen(id)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            {art ? (
              <Image source={art} style={styles.thumb} />
            ) : (
              <View style={[styles.thumb, styles.thumbLocked]}>
                <Text style={styles.lock}>{ready ? PLAIN_GLYPH[id] : '🔒'}</Text>
              </View>
            )}
            <View style={styles.text}>
              <Text style={[styles.name, !ready && styles.dim]}>{rules.units[id].name}</Text>
              <Text style={styles.sub}>{`${UNIT_INFO[id].type} · power ${rules.units[id].power}`}</Text>
              <Text style={[styles.sub, ready && styles.ready]}>{statusLine(id, kingdom)}</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 72,
    padding: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.3)',
  },
  pressed: { opacity: 0.7 },
  thumb: { width: 48, height: 64, borderRadius: 4 },
  thumbLocked: { backgroundColor: '#2A3150', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#5B5F78' },
  lock: { fontSize: 18, opacity: 0.7 },
  text: { flex: 1, gap: 2 },
  name: { color: UI.text, fontSize: 16, fontWeight: '800' },
  dim: { color: UI.muted },
  sub: { color: UI.muted, fontSize: 12 },
  ready: { color: '#8CE08A' },
  chevron: { color: UI.gold, fontSize: 26, fontWeight: '300' },
});
