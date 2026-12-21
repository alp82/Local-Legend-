// Asks for the newest over-the-air version of the app and restarts into it (docs/deploy.md), for
// the Settings and Debug screens. The app also looks on its own each time it starts.

import * as Updates from 'expo-updates';

/** Says each step as it goes; the last text is the outcome. The app restarts when there was one. */
export async function updateApp(say: (text: string) => void): Promise<void> {
  if (__DEV__ || !Updates.isEnabled) {
    say('This build can’t update itself.');
    return;
  }
  say('Looking for an update…');
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) {
      say('You have the newest version.');
      return;
    }
    say('Downloading…');
    await Updates.fetchUpdateAsync();
    say('Restarting…');
    await Updates.reloadAsync();
  } catch {
    say('That didn’t work. Check your connection and try again.');
  }
}
