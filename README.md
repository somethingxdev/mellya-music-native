# Mellya Music Native

A separate iOS client for Mellya. Svelte drives native SwiftUI views through
[Svelte Native](https://github.com/sveltenative/sveltenative).

Sign in with a Mellya account, then choose 5–12 favorite artists to unlock Home.
Returning listeners with at least five saved artists go straight to Home.
Home opens with curated mixes, artists and recently played tracks. Open the **Explore**
tab to load live moods, genres, charts and YouTube Music shelves. Search
songs or artists directly in the Search tab. Results appear as you type. On iPhone,
[SwiftyTube v0.1.0](https://github.com/SwiftyMedia/SwiftyTube/tree/v0.1.0)
sends search and browse requests on device. `src/lib/youtube.ts` maps the returned
JSON to app models; the browser preview uses a separate HTTP transport.
On iOS 26 and later the mini-player stays above the tabs while scrolling.
It appears once a track is selected, with play/pause, next and like controls.
Tap the mini-player to open Now Playing in a native sheet. Tap the down chevron
or pull down from the artwork at the top of the scroll view to return to the same catalog screen. The expanded player
holds playback controls, the AirPlay output picker and the queue.
`AVQueuePlayer` handles lock-screen controls and background audio.

Play automatically prefers a matching original recording from the bundled
[FckCensorData](https://github.com/Hazzz895/FckCensorData) index, including for
queued tracks. Likes and history keep the catalog ID. In direct mode, if a matched
original cannot be opened, playback reports an error instead of silently switching
recordings. Unmatched YouTube tracks still use YouTube. Refresh the metadata snapshot with
`node scripts/import-originals.mjs ../music-client/src/lib/core/uncensored.json`.

Artwork uses the same Nuke memory/disk cache in the catalog, player, and
lock-screen metadata. **Show lyrics** in Now Playing looks up the current
recording through LRCLIB when opened. Timed results follow playback; plain
lyrics and instrumental recordings have their own presentation.

The Xcode CI job also runs `swift-snapshot-testing` in a separate test-only
package. Its references are the rendered Svelte Native **view trees**, not
screenshots. To compare the dark player and compact accessory on macOS:

```sh
export PLAYER_SCENES="$(mktemp -d)"
node tests/snapshots/render.mjs "$PLAYER_SCENES"
swift test --package-path tests/snapshots
```

The native queue and catalog share one SwiftyTube guest music client. For YouTube
tracks, including upcoming tracks, `MusicService.swift` resolves a playback URL
with SwiftyTube, preferring AAC, and hands it to AVFoundation. Browser preview
supports the bundled tones. The app bundles the dependency's GPL-3.0 license.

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

To enable the required sign-in against an existing Mellya Supabase project in the artifact,
set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` under
**Settings → Secrets and variables → Actions → Variables**. The iPhone build
always uses SwiftyTube directly, independently of `VITE_MELLYA_CATALOG_URL`.

## Framework version

Both the JS package and the Xcode Swift package use upstream revision
[`36bed45`](https://github.com/sveltenative/sveltenative/tree/36bed4526bb5095bbd85d1d24b0d45d6320c8237).
The JS package and CLI are bundled as local npm archives in `vendor/` because the
renamed `@sveltenative/*` packages have not been published to npm yet.
When updating the renderer, update both dependencies together.

## Playback smoke check on iPhone

Search for Jack Harlow, open **Monica** (2026) on his artist page and verify
its nine tracks. Play **Trade Places** and check the queue advances to **Lonesome**.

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
4. Interrupt a playing track with a call. On ending the call, check that playback
   resumes when iOS recommends it. Repeat with playback already paused, or disconnect
   headphones during the call: the track must stay paused.
5. In Now Playing, use the audio output picker to select an AirPlay receiver and
   switch back to the phone. Check that the selected track and queue stay the same.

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
HTTPS origin and set `VITE_MELLYA_CATALOG_URL` for the browser preview.
Keep `/catalog/*` and `/audio/*` on the same server instance: playback links
expire and are kept in that process's memory.
The genre mascots are served from the Pocketmusic checkout under `/art/genres/*`.

For a streaming smoke check, sign in and reopen the app. Home should load
without a search. Open **Explore**, then a genre and an album, tap a song,
and collapse the player. Check that the mini-player shows the same track and
the audio plays past the first minute. Search for a song or
tap a track in Liked or History to check that it opens Now Playing.
