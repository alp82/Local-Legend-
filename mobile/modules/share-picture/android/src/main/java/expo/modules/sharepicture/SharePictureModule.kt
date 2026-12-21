package expo.modules.sharepicture

import android.content.ClipData
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Opens Android's share sheet with a picture and a message together. React Native's Share sends only
 * text on Android, and expo-sharing only a file.
 */
class SharePictureModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SharePicture")

    // `picture` is a content:// link to a PNG (File.contentUri in expo-file-system).
    AsyncFunction("share") { picture: String, message: String, title: String ->
      val uri = Uri.parse(picture)
      val send = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, uri)
        putExtra(Intent.EXTRA_TEXT, message)
        // Lets the share sheet preview the picture and the chosen app read it.
        clipData = ClipData.newRawUri(null, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      appContext.throwingActivity.startActivity(Intent.createChooser(send, title))
    }
  }
}
