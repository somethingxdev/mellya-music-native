# Mellya Music Native

A separate iOS client for Mellya. Svelte drives native SwiftUI views through
[swiftui-svelte](https://github.com/firatciftci/swiftui-svelte); there is no WebView.

Home opens on launch and loads the YouTube Music catalog directly from the
device via InnerTube (`src/lib/youtube.ts`), with no backend server required.
Browse moods and genres, charts, new releases, and YouTube Music shelves, search
tracks, or replay music from Liked and History. Now Playing holds playback controls
and the queue. `AVQueuePlayer` handles lock-screen controls and background audio.

The native queue opens a YouTube Music visitor session on the device, requests
the selected video ID, and plays its audio-only AAC URL with the same user agent.
When the player response needs signature extraction or a preroll wait, Swift
falls back to local [YouTubeKit](https://github.com/alexeichhorn/YouTubeKit)
extraction. Upcoming tracks use the same path. Browser preview supports the bundled tones.

## Development

Use SF Symbols for icon buttons and plain text for named actions. Keep button backgrounds transparent, including pressed and selected states.

With Node.js 22.12 or newer:

```sh
npm ci
npm run check
npm run build
```

These commands also run on Windows, but the native UI needs an iPhone or a Mac
with Xcode 27 and an iOS simulator runtime. `npm run dev` serves a live-reload
bundle for debug builds; it does not render the UI in a browser.

Run `npm run preview:ui` for a browser preview of the app's view tree and layouts.

On a Mac, to install and run the app in the iOS simulator:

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

To enable Liked and History against an existing Mellya Supabase project in the artifact,
set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` under
**Settings → Secrets and variables → Actions → Variables**. Explore, search, and
YouTube Music playback work without any variables. Optionally set
`VITE_MELLYA_CATALOG_URL` only if you want to route catalog traffic through
`server/catalog.mjs` instead of connecting directly from the app.

## Framework version

Both the JS package and the Xcode Swift package use upstream revision
[`00f850d`](https://github.com/firatciftci/swiftui-svelte/tree/00f850d1fc51004779dadd160aeed77323cafc52).
The JS package is bundled as a local npm archive in `vendor/` because the features
used by the current template are not available in the published `0.2.0`.
When updating the renderer, update both dependencies together.

## Playback smoke check on iPhone

For YouTube Music, search for a song and play it through to the end, seek near the
end, then check Next/Previous and automatic queue advance while locked. Quickly
select a different song while one is loading to check cancellation. Include
“Someone Like You” by Adele (`XqoanTj5pNY`) and `kJQP7kiw5Fk`, which returned
HTTP 403 on tail requests with the old iOS client.
The initial load can include a short wait imposed by YouTube's stream availability.
Run `npm test` for catalog-to-native routing checks; the CI iOS job builds the Swift integration.

1. From Liked or History, tap the waveform to open Now Playing. Open the queue,
   choose **Load demo tones**, then tap the first tone. It lasts 24 seconds.
2. Start the first tone again and lock the screen before `0:09`. Listen for the
   second, higher tone after the first ends. After the second ends, playback should stop.
3. Unlock the phone, replay a tone, and check pause/resume, Next, and Clear queue.

The app declares the background audio mode, but the locked-screen scenario needs
a physical iPhone.

## Liked and History

Copy `.env.example` to `.env.local` and set the same Supabase URL and publishable
key as the web app. Never use a secret or service-role key in a client build.
Rebuild the JS bundle, then sign in with an existing Mellya email and password.
The app stores the session in the iOS Keychain. Tap the heart in Now Playing
to save or remove the current catalog track. After 30 seconds of playback a listen
is added to the account's history, including automatic queue advances. Demo tones
are not recorded. Both tabs use the web app's existing tables and row policies;
tracks load newest first in pages of 50. Tap a playable entry to start there.

## Catalog server

Use Node.js 24 or newer. Keep a `pocketmusic` checkout next to this repository
with its dependencies installed, including dev dependencies (`bun install`).
The catalog server reuses that checkout's YouTube Music resolver, originals
and range proxy. Use `POCKETMUSIC_DIR` if the checkout is in another location.

Run `npm run catalog` from this repository. The server reads the Supabase
configuration from `.env.local` (or the runtime environment) and listens on
port `3001` by default (`PORT` overrides it). `/health` is available without
sign-in; the catalog checks the app's Supabase access token. Serve it at an
HTTPS origin, set `VITE_MELLYA_CATALOG_URL` to that origin, and rebuild the app.
Keep `/catalog/*` and `/audio/*` on the same server instance: playback links
expire and are kept in that process's memory.
The genre mascots are served from the Pocketmusic checkout under `/art/genres/*`.

For a streaming smoke check, sign in and reopen the app. Home should load
without a search. Open a genre and an album, tap a song, and check that the mini
player appears and the audio plays past the first minute. Search for a song or
tap a track in Liked or History to check that it opens Now Playing.
