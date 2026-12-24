import * as Network from 'expo-network';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState, useColorScheme } from 'react-native';

import { LoadingScreen } from '@/components/loading-screen';
import { PreviewUpdate } from '@/components/preview-update';
import { WindowHost } from '@/components/window';
import { recordAppOpen } from '@/lib/analyticsApi';
import { uploadNow } from '@/lib/queue';
// Importing tracking also defines the background location task at module load (needed for headless starts).
import { resumeTrackingIfWanted } from '@/lib/tracking';

// The phone's own splash stays until the loading screen's painting is ready (components/loading-screen.tsx).
SplashScreen.setOptions({ fade: true, duration: 250 });
void SplashScreen.preventAutoHideAsync().catch(() => {});

function onForeground() {
  // Analytics: every launch and every return to the foreground is one app open.
  recordAppOpen().catch(() => {});
  resumeTrackingIfWanted().catch(() => {});
  void uploadNow();
}

export default function RootLayout() {
  const colorScheme = useColorScheme();

  useEffect(() => {
    onForeground();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') onForeground();
    });
    let online = true;
    const network = Network.addNetworkStateListener(({ isConnected, isInternetReachable }) => {
      const nowOnline = Boolean(isConnected) && isInternetReachable !== false;
      if (nowOnline && !online) void uploadNow();
      online = nowOnline;
    });
    return () => {
      appState.remove();
      network.remove();
    };
  }, []);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <PreviewUpdate />
      <WindowHost>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="ruler" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="deeds" />
          <Stack.Screen name="friends" />
          <Stack.Screen name="look" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="debug" options={{ headerShown: true, title: 'Debug' }} />
        </Stack>
      </WindowHost>
      <LoadingScreen />
    </ThemeProvider>
  );
}
