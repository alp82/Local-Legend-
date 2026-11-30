// The bottom tab bar, laid out like the kingdom mockup in UI Assets/: Map, Army, Kingdom,
// Battle, Store. Map and Kingdom are screens; the other three show as coming soon until
// they exist. Tab screens stay mounted when you switch, so the map keeps its state.

import { TabList, TabSlot, TabTrigger, type TabTriggerSlotProps, Tabs } from 'expo-router/ui';
import { Image, type ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { UI } from '@/components/theme';

const ICONS = {
  map: require('@/assets/ui/tab-map.png'),
  army: require('@/assets/ui/tab-army.png'),
  kingdom: require('@/assets/ui/tab-kingdom.png'),
  battle: require('@/assets/ui/tab-battle.png'),
  store: require('@/assets/ui/tab-store.png'),
} satisfies Record<string, ImageSourcePropType>;

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & { icon: ImageSourcePropType; label: string };

function TabButton({ icon, label, isFocused, ...props }: TabButtonProps) {
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isFocused }}
      style={({ pressed }) => [styles.tab, isFocused && styles.tabOn, pressed && styles.pressed]}>
      <Image source={icon} style={styles.icon} />
      <Text style={[styles.label, isFocused && styles.labelOn]}>{label}</Text>
    </Pressable>
  );
}

/** A tab for a screen that doesn't exist yet. */
function SoonTab({ icon, label }: { icon: ImageSourcePropType; label: string }) {
  return (
    <View style={[styles.tab, styles.soon]} accessible accessibilityRole="tab" accessibilityLabel={`${label}, coming soon`} accessibilityState={{ disabled: true }}>
      <Image source={icon} style={styles.icon} />
      <Text style={styles.label}>Soon</Text>
    </View>
  );
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs style={styles.root}>
      <TabSlot />
      <TabList asChild>
        {/* TabList's asChild child must get one style object, not an array. */}
        <View style={StyleSheet.flatten([styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }])}>
          <TabTrigger name="map" href="/" asChild>
            <TabButton icon={ICONS.map} label="Map" />
          </TabTrigger>
          <SoonTab icon={ICONS.army} label="Army" />
          <TabTrigger name="kingdom" href="/kingdom" asChild>
            <TabButton icon={ICONS.kingdom} label="Kingdom" />
          </TabTrigger>
          <SoonTab icon={ICONS.battle} label="Battle" />
          <SoonTab icon={ICONS.store} label="Store" />
        </View>
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: UI.ink },
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    gap: 4,
    paddingTop: 6,
    paddingHorizontal: 8,
    backgroundColor: UI.ink,
    borderTopWidth: 2,
    borderTopColor: UI.goldLine,
  },
  tab: {
    flex: 1,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  tabOn: { backgroundColor: UI.selected, borderColor: UI.goldLine },
  soon: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
  icon: { width: 34, height: 34 },
  label: { color: UI.muted, fontSize: 11, fontWeight: '600' },
  labelOn: { color: UI.gold },
});
