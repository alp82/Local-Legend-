import * as Battery from 'expo-battery';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, View, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlayerSection } from '@/components/player-section';
import { forgetFirstMines } from '@/hooks/use-first-mines';
import { startMapReveal } from '@/hooks/use-map-reveal';
import { startTutorial } from '@/hooks/use-tutorial';
import { onQueueEvent } from '@/lib/db';
import { COMPASS_SIZE, HERO_SIZE, MIST_LEVELS, setDebugSetting, useDebugSettings, type DebugToggle } from '@/lib/debugSettings';
import { updateApp } from '@/lib/appUpdate';
import { batchLog, getDiagnostics, sessionLog } from '@/lib/diagnostics';
import { uploadNow } from '@/lib/queue';

// Change this value and publish with `npm run update:preview -- "message"` to verify OTA delivery.
const BUILD_MARKER = 'v6';

function formatDate(date: Date | null) {
  return date ? date.toISOString() : '—';
}

const time = (t: number | null | undefined) => (t ? new Date(t).toLocaleTimeString() : '—');

function useDiagnostics() {
  const [snapshot, setSnapshot] = useState(() => ({ diag: getDiagnostics(), log: sessionLog() }));
  const [battery, setBattery] = useState<number | null>(null);
  const [optimized, setOptimized] = useState<boolean | null>(null);

  useEffect(() => {
    const refresh = () => {
      setSnapshot({ diag: getDiagnostics(), log: sessionLog() });
      Battery.getBatteryLevelAsync().then(setBattery, () => setBattery(null));
    };
    refresh();
    Battery.isBatteryOptimizationEnabledAsync().then(setOptimized, () => setOptimized(null));
    const unsubscribe = onQueueEvent(refresh);
    const timer = setInterval(refresh, 5000);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, []);

  return { ...snapshot, battery, optimized };
}

export default function DebugScreen() {
  const dark = useColorScheme() === 'dark';
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { diag, log, battery, optimized } = useDiagnostics();
  const mapSettings = useDebugSettings();

  const rows: [string, string][] = [
    ['Build marker', BUILD_MARKER],
    ['App version', Constants.expoConfig?.version ?? '—'],
    ['Updates enabled', String(Updates.isEnabled)],
    ['Channel', Updates.channel ?? '—'],
    ['Runtime version', Updates.runtimeVersion ?? '—'],
    ['Update ID', Updates.updateId ?? '—'],
    ['Created at', formatDate(Updates.createdAt)],
    ['Embedded launch', String(Updates.isEmbeddedLaunch)],
  ];

  const upload = diag.lastUpload;
  const trackingRows: [string, string][] = [
    ['Tracking', diag.tracking ? 'On' : 'Off'],
    ['Session', diag.sessionId ?? '—'],
    ['Points today', String(diag.pointsToday)],
    ['Queued / sent (7 days)', `${diag.queued} / ${diag.sent}`],
    [
      'Last fix',
      diag.lastFix ? `${time(diag.lastFix.t)}, ±${Math.round(diag.lastFix.acc ?? 0)} m` : '—',
    ],
    [
      'Last upload',
      !upload
        ? '—'
        : upload.ok
          ? `${time(upload.at)} OK, ${upload.points} pts, +${upload.result.newCells} cells${upload.result.duplicate ? ' (duplicate)' : ''}`
          : `${time(upload.at)} failed: ${upload.error}`,
    ],
    ['Retry', diag.nextRetryAt ? `${time(diag.nextRetryAt)} (${diag.failedAttempts} failures)` : '—'],
    ['Battery', battery === null || battery < 0 ? '—' : `${Math.round(battery * 100)}%`],
    ['Last task error', diag.lastTaskError ?? '—'],
    ['Last close error', diag.lastCloseError ?? '—'],
  ];

  async function checkForUpdate() {
    setBusy(true);
    await updateApp(setStatus);
    setBusy(false);
  }

  function shareLog() {
    const header = `Sneakers & Swords ${BUILD_MARKER} · ${Platform.OS} ${Platform.Version} · ${Updates.updateId ?? 'embedded'}`;
    const status = trackingRows.map(([k, v]) => `${k}: ${v}`).join('\n');
    Share.share({ message: `${header}\n\n${status}\n\n${log}\n\nBatches:\n${batchLog()}` });
  }

  const text = { color: dark ? '#f2f2f2' : '#111' };
  const muted = { color: dark ? '#a0a0a0' : '#555' };

  const toggle = (key: DebugToggle, label: string, hint: string) => (
    <View style={styles.inline}>
      <View style={styles.flex}>
        <Text style={[styles.value, text]}>{label}</Text>
        <Text style={[styles.label, muted]}>{hint}</Text>
      </View>
      <Switch accessibilityLabel={label} value={mapSettings[key]} onValueChange={(v) => setDebugSetting(key, v)} />
    </View>
  );

  const stepper = (key: 'heroSize' | 'compassSize', label: string, range: typeof HERO_SIZE | typeof COMPASS_SIZE) => {
    const value = mapSettings[key];
    const set = (v: number) => setDebugSetting(key, Math.min(range.max, Math.max(range.min, v)));
    return (
      <View style={styles.inline}>
        <View style={styles.flex}>
          <Text style={[styles.value, text]}>{`${label}: ${value} dp`}</Text>
          <Text style={[styles.label, muted]}>{`${range.min}–${range.max} dp, ${range.initial} by default. Until the app restarts.`}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} smaller`}
          disabled={value <= range.min}
          onPress={() => set(value - range.step)}
          style={({ pressed }) => [styles.smallButton, (pressed || value <= range.min) && styles.buttonPressed]}>
          <Text style={styles.buttonText}>−</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} larger`}
          disabled={value >= range.max}
          onPress={() => set(value + range.step)}
          style={({ pressed }) => [styles.smallButton, (pressed || value >= range.max) && styles.buttonPressed]}>
          <Text style={styles.buttonText}>+</Text>
        </Pressable>
      </View>
    );
  };

  const table = (items: [string, string][]) => (
    <View style={styles.table}>
      {items.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text style={[styles.label, muted]}>{label}</Text>
          <Text style={[styles.value, text]} selectable>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.container, { backgroundColor: dark ? '#000' : '#fff' }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.heading, text]}>Tracking</Text>
        {table(trackingRows)}
        {optimized && (
          <View style={styles.inline}>
            <Text style={[styles.status, muted, styles.flex]}>
              Battery optimization is on for this app. Some phones stop tracking when the screen is off.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS').catch(() =>
                  Linking.openSettings(),
                )
              }
              style={({ pressed }) => [styles.smallButton, pressed && styles.buttonPressed]}>
              <Text style={styles.buttonText}>Settings</Text>
            </Pressable>
          </View>
        )}
        <View style={styles.inline}>
          <Pressable
            accessibilityRole="button"
            onPress={() => void uploadNow()}
            style={({ pressed }) => [styles.button, styles.flex, pressed && styles.buttonPressed]}>
            <Text style={styles.buttonText}>Upload now</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={shareLog}
            style={({ pressed }) => [styles.button, styles.flex, pressed && styles.buttonPressed]}>
            <Text style={styles.buttonText}>Share log</Text>
          </Pressable>
        </View>
        <Text style={[styles.heading, text]}>Session log</Text>
        <Text style={[styles.log, text]} selectable>
          {log}
        </Text>

        <Text style={[styles.heading, text]}>Map overlays</Text>
        {toggle(
          'legendMap',
          'Legend map',
          'The painted map over the street map. While it shows, the map does not zoom out past where the painting ends. Where a tile is not painted yet, the street map shows. Kept after a restart.',
        )}
        {toggle('alignmentGrid', 'Show alignment grid', 'Claim cell outlines (zoom 21 tiles) at map zoom 17+.')}
        {toggle(
          'fakeTerritory',
          'Fake territory (50 km²)',
          'Replaces your land and sites on this phone with a synthetic realm around the map center. Nothing is uploaded.',
        )}
        <View style={styles.inline}>
          <View style={styles.flex}>
            <Text style={[styles.value, text]}>{`Mist: ${mapSettings.mist}`}</Text>
            <Text style={[styles.label, muted]}>Players always have it high. Full hides everything under it. Until the app restarts.</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change how thick the Mist is"
            onPress={() => setDebugSetting('mist', MIST_LEVELS[(MIST_LEVELS.indexOf(mapSettings.mist) + 1) % MIST_LEVELS.length])}
            style={({ pressed }) => [styles.smallButton, pressed && styles.buttonPressed]}>
            <Text style={styles.buttonText}>Change</Text>
          </Pressable>
        </View>
        {toggle('perfReadout', 'Perf readout', 'Fog build time, feature counts and JS frame drops on the map.')}

        <Text style={[styles.heading, text]}>Hero on the map</Text>
        {stepper('heroSize', 'Hero', HERO_SIZE)}
        {stepper('compassSize', 'Compass circle', COMPASS_SIZE)}
        {toggle('gpsDot', 'Show the GPS dot', "The phone's own blue location dot under the hero, to compare where each one is.")}

        <Text style={[styles.heading, text]}>First steps</Text>
        <Text style={[styles.status, muted]}>
          Starts the five first steps again, as after the welcome pages. Steps already done tick off at once. The welcome pages themselves are in Settings, under How to play.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            startTutorial();
            setStatus('First steps started: see the bar above the tabs.');
          }}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
          <Text style={styles.buttonText}>Restart the first steps</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            forgetFirstMines();
            startMapReveal();
            setStatus('The map reveal plays when you go back to the map. "?" marks only show for a player with no land.');
          }}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
          <Text style={styles.buttonText}>Play the map reveal again</Text>
        </Pressable>

        <Text style={[styles.heading, text]}>Build</Text>
        {table(rows)}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={checkForUpdate}
          style={({ pressed }) => [styles.button, (pressed || busy) && styles.buttonPressed]}>
          <Text style={styles.buttonText}>{busy ? 'Working…' : 'Check for update'}</Text>
        </Pressable>
        {status && <Text style={[styles.status, muted]}>{status}</Text>}
        <PlayerSection />
      </ScrollView>
    </SafeAreaView>
  );
}

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 24, gap: 24 },
  heading: { fontSize: 22, fontWeight: '700' },
  table: { gap: 12 },
  row: { gap: 2 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  label: { fontSize: 13 },
  value: { fontSize: 16, fontFamily: mono },
  log: { fontSize: 12, fontFamily: mono },
  button: { backgroundColor: '#208AEF', borderRadius: 8, paddingVertical: 14, alignItems: 'center' },
  smallButton: { backgroundColor: '#208AEF', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12 },
  buttonPressed: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  status: { fontSize: 14 },
});
