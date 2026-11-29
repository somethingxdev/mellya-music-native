# Mellya Music Native

A separate iOS client for Mellya. Svelte drives native SwiftUI views through
[swiftui-svelte](https://github.com/firatciftci/swiftui-svelte); there is no WebView.

The first screen plays two short AAC tones bundled with the app. Select a track,
pause or resume, skip, or clear and reset the queue. `AVQueuePlayer` owns the queue
and inserts the next item in the last 15 seconds of the current track.

## Development

With Node.js 22.12 or newer:

```sh
npm ci
npm run check
npm run build
```

These commands also run on Windows. To install and run the app in the iOS simulator,
use a Mac with Xcode 27 and an iOS simulator runtime:

```sh
npm run ios
```

The deployment target is iOS 18. For a physical device, open
`ios/MellyaMusic.xcodeproj` in Xcode and select a signing team.

## GitHub Actions

The **CI** workflow runs on pushes to `main`, pull requests, and manual dispatches.
The `xcode-27` job builds the Swift and Svelte app for a physical iPhone and
publishes the unsigned `MellyaMusic.ipa` under the run's **Artifacts**.
Download it from GitHub, open **My Apps → +** in **AltStore Classic** on your iPhone,
and select the file. AltStore signs it with your Apple account during installation.

To enable the Library tab against an existing Supabase project in the artifact,
set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` under
**Settings → Secrets and variables → Actions → Variables**. The demo playback
works without those variables.

## Framework version

Both the JS package and the Xcode Swift package use upstream revision
[`00f850d`](https://github.com/firatciftci/swiftui-svelte/tree/00f850d1fc51004779dadd160aeed77323cafc52).
The JS package is bundled as a local npm archive in `vendor/` because the features
used by the current template are not available in the published `0.2.0`.
When updating the renderer, update both dependencies together.

## Playback smoke check on iPhone

1. Open the app and play the first tone. Its duration is 24 seconds; the next item
   should appear as queued in the player at about `0:09`.
2. Start the first tone again and lock the screen before `0:09`. Listen for the
   second, higher tone after the first ends. After the second ends, playback should stop.
3. Unlock the phone, replay a tone, and check pause/resume, Next, Clear queue, and Reset demo.

The app declares the background audio mode, but the locked-screen scenario needs a physical
iPhone. Catalog search and streaming are not part of this build.

## Library

Copy `.env.example` to `.env.local` and set the same Supabase URL and publishable
key as the web app. Never use a secret or service-role key in a client build.
Rebuild the JS bundle, then sign in with an existing Mellya email and password.
The app stores the session in the iOS Keychain and reads up to 50 recent likes
through the existing database policies. These likes are read-only.
