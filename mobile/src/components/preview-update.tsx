import * as Updates from 'expo-updates';
import { useEffect, useState } from 'react';
import { Alert, AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { needsPreviewApk, previewApk } from '@/lib/previewUpdate';

export function PreviewUpdate() {
  const [available, setAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const installed = Updates.runtimeVersion;
    if (Platform.OS !== 'android' || Updates.channel !== 'preview' || !installed || dismissed) return;

    let lastCheck = 0;
    let pending: AbortController | undefined;
    async function check() {
      if (!installed || Date.now() - lastCheck < 15 * 60_000) return;
      lastCheck = Date.now();
      const request = new AbortController();
      pending = request;
      const timer = setTimeout(() => request.abort(), 10_000);
      try {
        const needed = await needsPreviewApk(installed, request.signal);
        if (!request.signal.aborted) setAvailable(needed);
      } catch {
        // Offline play should work even if GitHub is unreachable.
      } finally {
        clearTimeout(timer);
      }
    }
    void check();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void check();
    });
    return () => {
      listener.remove();
      pending?.abort();
    };
  }, [dismissed]);

  if (!available || dismissed) return null;
  return (
    <SafeAreaView edges={['top']} style={styles.banner}>
      <Text style={styles.title}>A new Android preview is ready</Text>
      <Text style={styles.body}>Download the APK and open it to update Sneakers & Swords.</Text>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={() => setDismissed(true)}>
          <Text style={styles.later}>Later</Text>
        </Pressable>
        <Pressable accessibilityRole="link" onPress={() => {
          Linking.openURL(previewApk).catch(() => Alert.alert('Could not open the download. Try again later.'));
        }}>
          <Text style={styles.update}>Update now</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: '#142f2b', paddingHorizontal: 18, paddingBottom: 10 },
  title: { color: '#fff5db', fontSize: 17, fontWeight: '700', marginTop: 12 },
  body: { color: '#dceae2', marginVertical: 6 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' },
  later: { padding: 14, color: '#fff5db' },
  update: { padding: 14, backgroundColor: '#f5cb79', color: '#142f2b', fontWeight: '700', borderRadius: 12 },
});
