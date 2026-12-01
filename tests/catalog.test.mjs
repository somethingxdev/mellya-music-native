import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./module.mjs";
import originals from "../src/lib/originals.json" with { type: "json" };

// Exercise the real catalog routing with the platform bridge replaced, without an iPhone.
async function catalog(catalogUrl) {
  const calls = [];
  const playback = {
    playYouTube: (...args) => calls.push(["youtube", ...args]),
    setQueue: (...args) => calls.push(["server", ...args]),
  };
  const youtube = await loadModule("../src/lib/youtube.ts", { "./youtube-transport.ts": await loadModule("../src/lib/youtube-transport.ts", {}) });
  const module = await loadModule("../src/lib/catalog.ts", {
    "./youtube": youtube,
    "./originals": await loadModule("../src/lib/originals.ts", { "./originals.json": { default: originals } }),
    "@sveltenative/swiftui/native": { nativeModule: () => playback },
  }, { VITE_MELLYA_CATALOG_URL: catalogUrl });
  return { play: module.playCatalogTrack, searchArtist: module.searchArtist, findAlbumCover: module.findAlbumCover, calls };
}

const tracks = ["kJQP7kiw5Fk", "dQw4w9WgXcQ"].map((id) => ({
  id, title: id, artist: "Artist", duration: 200, thumbnail: "https://example.com/cover.jpg",
}));

test("YouTube queue and selected index go to Swift without a JS stream request", async () => {
  const { play, calls } = await catalog();
  const signal = new AbortController().signal;
  await play(null, tracks[1], signal, tracks);
  assert.deepEqual(calls, [["youtube", tracks, 1, signal]]);
});

test("a cancelled selection never starts a native queue", async () => {
  const { play, calls } = await catalog();
  const controller = new AbortController();
  controller.abort();
  await play(null, tracks[0], controller.signal, tracks);
  assert.deepEqual(calls, []);
});

test("direct play and upcoming tracks prefer known originals without replacing catalog identities", async () => {
  const { play, calls } = await catalog();
  const cut = { ...tracks[0], artist: "ЩЕНКИ", title: "Gryaz", duration: 189 };
  const missing = { ...cut, id: "original:149360077" };
  const remix = { ...cut, id: tracks[1].id, title: "Грязь (Remix)" };
  const masked = { ...cut, artist: "!nnoluvv", title: "Секси Брюнетка" };
  const kaifograd = { ...tracks[1], artist: "Слава КПСС", title: "Кайфоград", duration: 154 };
  await play(null, kaifograd, new AbortController().signal, [cut, missing, remix, masked, kaifograd]);
  const [, queue, index] = calls[0];
  assert.equal(index, 4);
  assert.deepEqual(queue.map(t => [t.id, t.originalFile]), [
    [cut.id, "149665384"], [missing.id, "149665384"], [remix.id, undefined], [masked.id, "137804024"],
    [kaifograd.id, "117219738"],
  ]);
});

test("an unsupported like cannot block a playable track or change its identity", async () => {
  const { play, calls } = await catalog();
  const track = { ...tracks[0], thumbnail: null };
  const original = { ...track, id: "original:42" };
  const signal = new AbortController().signal;
  await play(null, track, signal, [original, track]);
  assert.deepEqual(calls, [["youtube", [track], 0, signal]]);
  await assert.rejects(play(null, original, signal), /unavailable/);
});

test("replaying a repeated history entry starts at the selected occurrence", async () => {
  const { play, calls } = await catalog();
  const queue = [...tracks, { ...tracks[0] }];
  const signal = new AbortController().signal;
  await play(null, queue[2], signal, queue);
  assert.deepEqual(calls, [["youtube", queue, 2, signal]]);
});

test("configured catalog server still requires its authenticated stream path", async () => {
  const { play, calls } = await catalog("https://catalog.example.com");
  await assert.rejects(play(null, tracks[0], new AbortController().signal), /Sign in/);
  assert.deepEqual(calls, []);
});

test("artist search uses the authenticated catalog without a direct YouTube request", async (t) => {
  const { searchArtist } = await catalog("https://catalog.example.com");
  const api = { auth: { getSession: async () => ({ data: { session: { access_token: "account-token" } } }) } };
  const fetch = t.mock.method(globalThis, "fetch", async (url, { headers }) => {
    assert.equal(new URL(url).origin, "https://catalog.example.com");
    assert.equal(new URL(url).pathname, "/catalog/search/artist");
    assert.equal(new URL(url).searchParams.get("q"), "R&B");
    assert.equal(headers.Authorization, "Bearer account-token");
    return Response.json({ artist: null });
  });
  const signal = new AbortController().signal;
  assert.equal(await searchArtist(api, "R&B", signal), undefined);
  await assert.rejects(searchArtist(null, "R&B", signal), /Sign in/);
  assert.equal(fetch.mock.callCount(), 1);
});

test("video artwork is replaced only by a matching song and artist", async (t) => {
  const { findAlbumCover } = await catalog("https://catalog.example.com");
  const api = { auth: { getSession: async () => ({ data: { session: { access_token: "token" } } }) } };
  const clip = { artist: "Ellie Goulding", title: "Love Me Like You Do (Official Video)", thumbnail: "https://i.ytimg.com/vi/clip/default.jpg" };
  const song = { ...clip, title: "Love Me Like You Do", thumbnail: "https://example.com/album.jpg" };
  t.mock.method(globalThis, "fetch", async () => Response.json([
    { ...song, artist: "Someone Else", thumbnail: "https://example.com/other.jpg" }, clip, song,
  ]));
  const signal = new AbortController().signal;
  assert.equal(await findAlbumCover(api, clip, signal), song.thumbnail);
  assert.equal(await findAlbumCover(api, { ...clip, title: "Love Me Like You Do (Live)" }, signal), null);
});

test("feed parsing preserves clip IDs and does not search for replacement artwork", async (t) => {
  const youtube = await loadModule("../src/lib/youtube.ts", { "./youtube-transport.ts": await loadModule("../src/lib/youtube-transport.ts", {}) });
  const entries = tracks.map(({ id }) => ({
    musicResponsiveListItemRenderer: {
      playlistItemData: { videoId: id },
      flexColumns: ["Stay", "Artist"].map((text) => ({
        musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text }] } },
      })),
    },
  }));
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({
    contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: {
      content: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: entries } }] } },
    } }] } },
  }));
  const page = await youtube.ytGetFeedPage(1, new AbortController().signal);
  assert.deepEqual(page.sections[0].tracks.map((track) => track.id), tracks.map((track) => track.id));
  assert.equal(fetch.mock.callCount(), 1);
});
