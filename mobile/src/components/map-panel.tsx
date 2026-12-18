// A small panel over the bottom of the map: what was tapped or asked, a line or two, and what to do
// about it. The map stays in view and in reach above it. The "?" marks, a reclaim, a site that isn't
// a mine, and the asks for the player's location all use it.

import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CloseButton } from './lair-ui';
import { UI } from './theme';
import { Button, Card, TEXT, Title } from './ui';

export type PanelAction = { label: string; onPress: () => void; kind?: 'primary' | 'secondary' };

export function MapPanel({
  title,
  line,
  text,
  actions = [],
  onClose,
}: {
  title: string;
  /** Under the title, in gold: what it is, how far. */
  line?: string;
  text?: ReactNode;
  /** Side by side, the one to press last. */
  actions?: PanelAction[];
  /** Without one, the panel waits for an answer. */
  onClose?: () => void;
}) {
  return (
    <Card strong style={styles.panel}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Title size={20}>{title}</Title>
          {line && <Text style={styles.line}>{line}</Text>}
        </View>
        {onClose && <CloseButton inline onPress={onClose} />}
      </View>
      {text && <Text style={TEXT.body}>{text}</Text>}
      {actions.length > 0 && (
        <View style={styles.actions}>
          {actions.map((a) => (
            <Button key={a.label} label={a.label} kind={a.kind} onPress={a.onPress} style={a.kind === 'secondary' ? styles.flex : styles.main} />
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // Wider than the way out beside it, so its words fit.
  main: { flex: 1.5 },
  panel: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  line: { color: UI.goldText, fontSize: 14, fontWeight: '700', marginTop: 2 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 2 },
});
