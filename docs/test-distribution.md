# Test distribution runbook

**Android testers** can bookmark the [latest preview APK](https://github.com/alp82/Local-Legend-/releases/latest/download/Local-Legend.apk). Open the downloaded file and install over the existing app. The November preview needs this step once. On the December 12 preview, use **Check for update** on the Debug screen to get the banner. Future native changes offer **Update now** in the app. Regular changes arrive over the air.

**iPhone testers** install [TestFlight](https://testflight.apple.com/) once and open the [Friends public link](https://testflight.apple.com/join/gJkpQWqB) on their phone. Turn on Automatic Updates for Local Legend. A registered device and Developer Mode are only needed for the separate ad hoc workflow below. The public link belongs to the Friends external group. New testers can join only while that group has an approved build in testing; the [privacy policy](privacy.md) is the URL Apple shows on Test Information.

Run every command from `mobile/`. The Expo account is `alperortac`, and `eas-cli` is already logged in on this machine. Run the CLI as `npx eas-cli@latest <command>` or through the npm scripts in `mobile/package.json`.

## Key facts

- Bundle identifier and Android package: `com.alperortac.locallegend`.
- Apple team: `QKFZC8CC8J` (Alper Ortac, Individual).
- Build profiles in `eas.json`:
  - `development`: development client, internal distribution, channel `development`.
  - `preview`: standalone build, internal distribution, channel `preview`, Android APK.
  - `testflight`: extends `preview` with store distribution and an auto-incremented build number, for iOS App Store Connect and TestFlight. Channel `preview`, so iPhone testers get the same OTA updates as Android testers.
  - `production`: channel `production`.
- Submit profiles in `eas.json`: `testflight` (Apple team and bundle identifier set; the App Store Connect app ID is resolved at submit time) and `production`.
- The runtime version policy is `fingerprint`. JavaScript and asset changes ship OTA. Changes to native dependencies, config plugins, or permissions change the fingerprint and need a new build.
- The Debug screen shows the `BUILD_MARKER` constant, the `expo-updates` update ID, channel, runtime version, whether the running bundle is embedded or OTA, and a **Check for update** button.

## Before you begin

1. Confirm you have a paid Apple Developer Program membership. TestFlight and ad hoc distribution both need it. Ad hoc distribution to a physical iPhone uses ad hoc provisioning, which requires a paid account and allows at most 100 iPhones per membership year.
2. If your membership is new or recently renewed, expect a 24 to 72 hour delay before a newly registered device can be added to a provisioning profile. If the first iOS build fails right after you register a device, wait and retry.
3. On Android, be ready to allow your browser or file manager to install unknown apps (**Settings > Apps > Special app access > Install unknown apps**; the exact path varies by manufacturer).

## Register your iPhone

1. Run `npx eas-cli@latest device:create` and choose the website option. The CLI prints a URL and QR code.
2. Open the URL on the iPhone in Safari and install the provisioning profile it offers. This sends the device UDID to Expo.
3. Run `npx eas-cli@latest device:list` and confirm the iPhone appears. Optionally run `npx eas-cli@latest device:rename` to give it a friendly name.

Only iOS builds created after a device is registered install on that device. When you add a device later, register it, then either rebuild or re-sign an existing build:

```sh
npx eas-cli@latest build:resign --platform ios --target-profile preview
```

Run iOS builds interactively and sign in with your Apple account when prompted, so EAS can update the ad hoc provisioning profile with the new device.

## Manual fallback for preview builds

Preview builds are standalone. They don't need a development server, so they're what you use to test OTA updates.

1. Start both builds:

   ```sh
   npm run build:preview:android
   npm run build:preview:ios
   ```

2. When each build finishes, open its page on expo.dev (the CLI prints the link), click **Install**, and send the install link to the phone. You can also scan the QR code on the phone.
3. On Android, download the APK, allow the install when prompted, and open the app.
4. On iPhone, open the link in Safari, install the app, then enable Developer Mode (iOS 16 and later):
   1. Open the app. When iOS shows an alert about Developer Mode, tap **OK**.
   2. Go to **Settings > Privacy & Security > Developer Mode** and turn on the toggle.
   3. Tap **Restart**.
   4. After the restart, unlock the phone, tap **Turn On**, and enter your passcode.

   You only do this once per device.
5. On both phones, check that the home screen shows channel `preview`, a runtime version, and an embedded (not OTA) launch.

## Distribute to iPhone testers with TestFlight

iPhone testers install the app through Apple's TestFlight app. You don't need an iPhone yourself. The `testflight` build profile creates a store-signed build on channel `preview`, and the `testflight` submit profile uploads it to App Store Connect.

### Signing and first upload

Expo manages the distribution certificate, App Store provisioning profile and submission key for
`com.alperortac.locallegend`. Reuse these credentials. The signing certificate is also used by another app.
The App Store Connect record must use the same bundle ID and team as the `testflight` profile.

Before the first upload, confirm the record in [App Store Connect](https://appstoreconnect.apple.com/apps).
Run `npx eas submit:status -p ios -e testflight --json --non-interactive` to check Apple's app ID and
available builds. For a manual upload, select the exact store build from
`npx eas build:list -p ios --profile testflight` and run
`npx eas submit -p ios -e testflight --id <build-id> --no-auto-testflight-setup`.
Use the existing App Store Connect API key. Check TestFlight for processing errors and any outstanding
[export compliance questions](https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption).
The publisher confirmed exempt encryption for build 3 in App Store Connect. Future builds carry
`ITSAppUsesNonExemptEncryption: false` in `mobile/app.json`. Reassess the declaration when adding or
changing cryptography, including third-party libraries. The fingerprint hook excludes only this
false value from runtime matching so existing iOS and Android installations keep receiving updates.

### Test information for Apple

**Beta description**

Local Legend turns your walks into a kingdom. Explore your neighborhood to clear the Mist, claim land,
collect treasure and choose where to build. When walk tracking is on, the game records your route even
with the phone locked and sends location points to the game server to calculate territory.

**What to test**

Turn on walk tracking in Activity, allow location access, and take a short walk with your phone locked.
Reopen the map, turn tracking off and check the distance and newly claimed land. Try a chest reward and
check the sound and vibration settings. Please report any gaps in your walk or unusual battery drain.

**Review notes**

The game creates an anonymous player session automatically. No sign-in credentials are required. Signing in with an email address is optional, under Settings ([accounts](accounts.md)).
The map uses precise location. Background location lets players put their phones away during walks
and still receive credit. Use the tracking switch in Activity to start and stop recording.

### Choose internal or external testing

| | Internal testing | External testing |
| --- | --- | --- |
| Who | Up to 100 people who are App Store Connect users on your team | Up to 10,000 people with any email address, or a public link |
| Review | None. Builds are available right after processing. | Beta App Review for the first build of each version. Usually under a day. |
| Required information | None | Beta App Description, feedback email, contact name, phone and email for the reviewer, and sign-in details if the app needs an account |
| Build lifetime | 90 days | 90 days |

Use external testing for friends so they do not need access to App Store Connect. Keep internal testing for the development team.

A privacy policy URL is required for external testing. The live policy is [docs/privacy.md](privacy.md), linked from Test Information as `https://github.com/alp82/Local-Legend-/blob/main/docs/privacy.md`. Because the app records location, keep that page honest and update it when the data we record changes.

Beta App Review checks location use. Make the Beta App Description explain the background location recording, and match the permission prompts in `app.json`.

### Invite internal testers

1. In [Users and Access](https://appstoreconnect.apple.com/access/users), click **+**, enter the tester's name and email, choose the **Customer Support** or **Marketing** role (the least access that works), and allow access to the Local Legend app.
2. The tester accepts the App Store Connect invitation email.
3. In App Store Connect, open **Apps > Local Legend > TestFlight**. Under **Internal Testing**, select **Team (Expo)** (or create a group), click **+** next to **Testers**, and add the tester.
4. The tester gets a TestFlight email, installs **TestFlight** from the App Store, and taps **View in TestFlight**, or enters the redeem code.

### Invite external testers

1. In **TestFlight > Test Information**, fill in the **Beta App Description**, **Feedback Email**, **Privacy Policy URL**, and **Beta App Review Information** (your contact details). The app signs players in anonymously.
2. Under **External Testing**, click **+**, and create a group, such as `Friends`.
3. In the group, add the build, answer **What to Test**, and click **Submit for Review**.
4. After approval, add testers by email under **Testers**, or share the existing [Friends public link](https://testflight.apple.com/join/gJkpQWqB). The link stays the same across builds of this group.
5. Testers install **TestFlight** from the App Store and open the email or the link on their iPhone.

The TestFlight workflow keeps Friends current: each new upload joins the group and goes to Beta App Review on its own. Later builds of the same version are usually approved within minutes. A new version, such as `1.1.0`, gets a full review again.

### Updates after the first upload

Deploy publishes compatible JavaScript and asset updates on the preview channel. The separate
[TestFlight workflow](deploy.md#app-updates) builds and uploads new iOS runtimes and renews old builds.
Check the Friends group after each upload and add the build for external review when needed.
The public link belongs to the group, so testers can keep using it.

## Use development builds day to day

Development builds load JavaScript from your computer, so you see changes instantly without publishing updates.

1. Build and install the development client the same way as the preview builds:

   ```sh
   npm run build:dev:android
   npm run build:dev:ios
   ```

2. Run `npm start` on your computer.
3. Open the Local Legend development build on the phone and connect to the server it lists, or scan the QR code in the terminal. Your phone and computer must be on the same network.

In development builds, `Updates.channel` and `Updates.updateId` are `null`, and **Check for update** doesn't work. Use the preview builds for OTA checks.

## Verify OTA updates

Merged changes under `mobile/` publish themselves to the `preview` channel ([deploy.md](deploy.md), "App
updates"), when the testers' builds can run them. Publish by hand only to test something before merging.

1. Note the current `BUILD_MARKER` and update ID on both phones.
2. Change `BUILD_MARKER` in `mobile/` to a new value.
3. Publish the update to the `preview` channel:

   ```sh
   npm run update:preview -- "Change build marker" --platform android
   npm run update:preview -- "Change build marker" --platform ios
   ```

   Run the `ios` command once an iOS build exists. Pass `--platform android` or `--platform ios` because the web export fails on `expo-sqlite`. Pass it on the command line, not in the script: the runtime fingerprint includes the `scripts` section of `mobile/package.json`, so editing any script changes the runtime version and installed builds stop receiving updates.

4. On each phone, either tap **Check for update**, or force-close and reopen the app. By default, the app downloads an update in the background at launch and applies it on the next cold start, so you might need to force-close and reopen it twice.
5. Confirm on both phones:
   - `BUILD_MARKER` shows the new value.
   - The update ID changed and matches the update on expo.dev.
   - The launch shows OTA, not embedded.
   - The runtime version is unchanged.

## Decide between OTA and a new build

Publish OTA when you change only JavaScript, TypeScript, or assets. Create new builds for both platforms when you:

- Add, remove, or upgrade a package that contains native code.
- Add or change a config plugin or anything in `app.json` that affects native projects.
- Add or change permissions, such as location or background modes.
- Upgrade the Expo SDK or React Native.

To check, compare the local fingerprint with the installed build:

```sh
npx eas-cli@latest fingerprint:compare --build-id <build-id> --environment preview
```

Run `npx eas-cli@latest fingerprint:compare` with no arguments to pick builds interactively, or `npx eas-cli@latest fingerprint:generate --platform ios --environment preview` to print the current fingerprint. If the fingerprint differs, an update published now targets a runtime version that no installed build has, so the phones won't receive it until you rebuild.

## Troubleshoot

**The update doesn't appear.**

- Confirm the build and the update use the same channel (`preview`) on the home screen and on expo.dev.
- Confirm the update's runtime version matches the one shown on the home screen. A mismatch means the fingerprint changed and you need a new build.
- Force-close and reopen the app twice. The first launch downloads the update, and the next cold start applies it.
- Confirm you're testing a preview build, not a development build.

**The iPhone won't install or open the app.**

- If the install fails, confirm the iPhone was registered before the build was created. If not, rebuild or re-sign.
- If the app won't open, turn on Developer Mode as described earlier.
- An "Untrusted Developer" prompt applies to enterprise-signed builds, not ad hoc ones. If you see it, go to **Settings > General > VPN & Device Management** and trust the developer.

**Android blocks the APK.** Google Play Protect may warn about an app from an unknown developer. Tap **More details > Install anyway**. If the install is blocked entirely, check that the source app is allowed to install unknown apps.
