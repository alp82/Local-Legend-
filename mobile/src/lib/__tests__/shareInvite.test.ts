import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Platform, Share } from 'react-native';

import SharePicture from '../../../modules/share-picture';
import { shareInvite } from '../shareInvite';

jest.mock('../../../modules/share-picture', () => ({ __esModule: true, default: { share: jest.fn(async () => {}) } }));

const picture = { uri: 'file:///cache/my-kingdom.png', contentUri: 'content://files/my-kingdom.png' };

describe('sending an invite', () => {
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  const android = SharePicture!.share as jest.Mock;
  afterEach(() => {
    share.mockClear();
    android.mockClear();
  });

  it('sends the picture and the message together on the iPhone', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await shareInvite('Join me', picture);
    expect(share).toHaveBeenCalledWith({ message: 'Join me', url: picture.uri });
    expect(android).not.toHaveBeenCalled();
  });

  it('and on Android, through its own share sheet', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await shareInvite('Join me', picture);
    expect(android).toHaveBeenCalledWith(picture.contentUri, 'Join me', 'Invite a friend');
    expect(share).not.toHaveBeenCalled();
  });

  it('sends the message alone when there’s no picture', async () => {
    for (const os of ['ios', 'android'] as const) {
      jest.replaceProperty(Platform, 'OS', os);
      await shareInvite('Join me', null);
      expect(share).toHaveBeenLastCalledWith({ message: 'Join me' });
    }
    expect(android).not.toHaveBeenCalled();
  });
});
