// Sending a friend invite (docs/friends.md): the message, with the picture of the kingdom when there
// is one. The iPhone's share sheet takes both from React Native's Share; Android's needs the small
// module in modules/share-picture.

import { Platform, Share } from 'react-native';

import SharePicture from '../../modules/share-picture';

/** The picture as a file on the phone. */
export type PictureFile = { uri: string; contentUri: string };

/** Opens the share sheet. Without a picture, or where one can't be sent, the message goes alone. */
export async function shareInvite(message: string, picture: PictureFile | null): Promise<void> {
  if (picture && Platform.OS === 'ios') {
    await Share.share({ message, url: picture.uri });
  } else if (picture && Platform.OS === 'android' && SharePicture) {
    await SharePicture.share(picture.contentUri, message, 'Invite a friend');
  } else {
    await Share.share({ message });
  }
}
