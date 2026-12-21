import { requireOptionalNativeModule } from 'expo';

type SharePicture = {
  /** Opens the share sheet with a PNG (a content:// link) and a message. */
  share(picture: string, message: string, title: string): Promise<void>;
};

/** Android only; null on the iPhone, where React Native's Share sends both. */
export default requireOptionalNativeModule<SharePicture>('SharePicture');
