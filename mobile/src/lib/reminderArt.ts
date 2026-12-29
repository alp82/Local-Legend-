// The paintings on the reminders (scripts/paint-notification-art.mjs), as files of the app's own: the
// phone reads one when it shows the reminder, days after the app was closed.
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';

import type { ReminderPicture } from './reminderPlan';

const PICTURES: Record<ReminderPicture, number> = {
  brute: require('@/assets/notifications/brute.jpg'),
  goblin: require('@/assets/notifications/goblin.jpg'),
  shaman: require('@/assets/notifications/shaman.jpg'),
  elder: require('@/assets/notifications/elder.jpg'),
  boss: require('@/assets/notifications/boss.jpg'),
  chest: require('@/assets/notifications/chest.jpg'),
  lair: require('@/assets/notifications/lair.jpg'),
  castle: require('@/assets/notifications/castle.jpg'),
};

/** The picture as a file:// address, or undefined when it can't be had: a reminder does without. */
export async function reminderPicture(name: ReminderPicture): Promise<string | undefined> {
  try {
    const asset = await Asset.fromModule(PICTURES[name]).downloadAsync();
    if (!asset.localUri?.startsWith('file://')) return undefined;
    // Not where the asset is: that's a cache the phone may empty, or an update's folder that goes
    // with the next one. Named after what's in it, so a new painting gets a new file.
    const folder = new Directory(Paths.document, 'reminders');
    const file = new File(folder, `${name}-${asset.hash ?? 'art'}.jpg`);
    if (!file.exists) {
      folder.create({ intermediates: true, idempotent: true });
      await new File(asset.localUri).copy(file);
    }
    return file.uri;
  } catch (e) {
    console.warn('reminder picture', e);
    return undefined;
  }
}
