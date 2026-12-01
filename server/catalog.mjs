import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { searchArtist } from "../src/lib/youtube.ts";

// Share the existing resolver and proxy during the migration. Their dependencies
// (including jsdom for the resolver) are installed in the Pocketmusic checkout.
const pocket = pathToFileURL(resolve(process.env.POCKETMUSIC_DIR ?? "../pocketmusic") + "/");
const requirePocket = createRequire(new URL("package.json", pocket));
const fromPocket = (file) => import(new URL(file, pocket).href);
const [{ serve }, { Hono }, { JSDOM }, { createYouTube }, { youtubeProxy }, originals] =
  await Promise.all([
    import(pathToFileURL(requirePocket.resolve("@hono/node-server")).href),
    import(pathToFileURL(requirePocket.resolve("hono")).href),
    import(pathToFileURL(requirePocket.resolve("jsdom")).href),
    fromPocket("src/lib/core/youtube.ts"),
    fromPocket("server/proxy.ts"),
    fromPocket("src/lib/core/uncensored.ts"),
  ]);

const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!supabaseUrl || !publishableKey) throw new Error("Set the Supabase URL and publishable key.");
const auth = createClient(supabaseUrl, publishableKey, {
  auth: { persistSession: false },
  global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5_000) }) },
}).auth;

const { window } = new JSDOM("", { url: "https://www.youtube.com/" });
Object.assign(globalThis, { window, document: window.document });
const originalTracks = JSON.parse(
  await readFile(new URL("src/lib/core/uncensored.json", pocket), "utf8"),
);

function proxy(target, init) {
  const address = "/__proxy?url=" + encodeURIComponent(target);
  return youtubeProxy.request(address, init);
}

let client;
function youtube() {
  return (client ??= createYouTube({
    async fetch(input, init) {
      const req = new Request(input, init);
      const body = req.body ? await req.arrayBuffer() : undefined;
      return proxy(req.url, { method: req.method, headers: req.headers, body, signal: req.signal });
    },
  }).catch((error) => {
    client = undefined;
    throw error;
  }));
}

const app = new Hono();
app.get("/health", (c) => c.text("ok"));
app.get("/art/genres/:file", async (c) => {
  const file = c.req.param("file");
  if (!/^[a-z0-9-]{1,80}\.webp$/.test(file)) return c.notFound();
  const art = await readFile(new URL(`public/genres/${file}`, pocket)).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return readFile(new URL("public/genres/default.webp", pocket));
  });
  return c.body(art, 200, { "Content-Type": "image/webp", "Cache-Control": "public, max-age=86400" });
});
const tokenCache = new Map();
const tokenCacheMax = 256;
const tokenCacheTtl = 30_000;

async function verifyToken(token) {
  const hash = createHash("sha256").update(token).digest("hex");
  const now = Date.now();
  const cachedUser = tokenCache.get(hash);
  if (cachedUser && cachedUser.until > now) {
    tokenCache.delete(hash);
    tokenCache.set(hash, cachedUser);
    return { user: cachedUser.user, error: null };
  }
  const { data, error } = await auth.getUser(token);
  if (data.user) {
    for (const [key, entry] of tokenCache) {
      if (entry.until <= now) tokenCache.delete(key);
    }
    if (tokenCache.size >= tokenCacheMax) tokenCache.delete(tokenCache.keys().next().value);
    tokenCache.set(hash, { user: data.user, until: now + tokenCacheTtl });
  }
  return { user: data.user, error };
}

app.use("/catalog/*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  const token = /^Bearer (\S+)$/i.exec(c.req.header("Authorization") ?? "")?.[1];
  if (!token) return c.json({ message: "Sign in to use the catalog." }, 401);
  const { user, error } = await verifyToken(token);
  if (error && (!error.status || error.status >= 500))
    return c.json({ message: "Could not verify your session. Try again shortly." }, 503);
  if (!user) return c.json({ message: "Sign in again to use the catalog." }, 401);
  await next();
});

app.get("/catalog/search", async (c) => {
  const query = c.req.query("q")?.trim();
  if (!query || query.length > 150) return c.json({ message: "Enter 1–150 characters." }, 400);
  const tracks = await (await youtube()).search(query);
  const removed = originals.removedMatching(query, originalTracks);
  return c.json(uniqueById([...tracks, ...removed]).slice(0, 50));
});

app.get("/catalog/search/artist", async (c) => {
  const query = c.req.query("q")?.trim();
  if (!query || query.length > 150) return c.json({ message: "Enter 1–150 characters." }, 400);
  const artist = await searchArtist(query, c.req.raw.signal);
  return c.json({ artist: artist ?? null });
});

function uniqueById(items) {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

function sectionsFor(sections) {
  return uniqueById(sections.map(({ title, tracks, items }) => ({
    id: JSON.stringify([title, tracks[0]?.id, items[0]?.id]),
    title,
    tracks: uniqueById(tracks),
    items: uniqueById(items),
  })));
}

// These catalog pages are the same for everyone on this server. Coalesce cold
// requests and keep the original site's 15-minute freshness window.
const pages = new Map();
function cached(key, load) {
  const existing = pages.get(key);
  if (existing?.until > Date.now()) return existing.result;
  if (pages.size >= 64 && !existing) pages.delete(pages.keys().next().value);
  const entry = { until: Date.now() + 15 * 60_000, result: Promise.resolve().then(load) };
  pages.set(key, entry);
  entry.result.catch(() => {
    if (pages.get(key) === entry) pages.delete(key);
  });
  return entry.result;
}

function homeFeed(page) {
  return cached(`feed:${page}`, async () => {
    if (page === 1) return (await youtube()).getHome();
    return (await homeFeed(page - 1))?.more?.();
  });
}

function feedResponse(feed, page) {
  return {
    page,
    sections: sectionsFor((feed?.sections ?? []).filter((section) => section.title !== "Quick picks")),
    nextPage: feed?.more && page < 10 ? page + 1 : null,
  };
}

app.get("/catalog/explore", async (c) => {
  const [genres, charts] = await Promise.allSettled([
    cached("genres", async () => sectionsFor(await (await youtube()).getGenres())),
    cached("explore", async () =>
      sectionsFor(await (await youtube()).getExplore())
        .sort((a, b) => Number(b.tracks.length > 0) - Number(a.tracks.length > 0))),
  ]);
  const value = (part) => part.status === "fulfilled" ? part.value : null;
  if (genres.status === "rejected" && charts.status === "rejected") throw charts.reason;
  return c.json({ genres: value(genres), charts: value(charts) });
});

app.get("/catalog/feed/:page", async (c) => {
  const page = Number(c.req.param("page"));
  if (!Number.isInteger(page) || page < 1 || page > 10) return c.notFound();
  return c.json(feedResponse(await homeFeed(page), page));
});

app.get("/catalog/pages/:kind/:id", async (c) => {
  const { kind, id } = c.req.param();
  if (!/^(album|playlist|artist|category)$/.test(kind) || !/^[\w=+/%-]{1,512}$/.test(id))
    return c.notFound();
  const page = await cached(`page:${kind}:${id}`, async () => {
    const yt = await youtube();
    if (kind === "category") return { sections: sectionsFor(await yt.getCategory(id)) };
    if (kind === "artist") {
      const artist = await yt.getArtist(id);
      const sections = [
        { title: "Top songs", tracks: artist.songs, items: [] },
        ...[
          ["Albums", artist.albums.items],
          ["Singles and EPs", artist.singles.items],
          ["Playlists", artist.playlists],
          ["Fans might also like", artist.similar],
        ].map(([title, items]) => ({ title, tracks: [], items })),
      ].filter(({ tracks, items }) => tracks.length || items.length);
      return { title: artist.name, thumbnail: artist.thumbnail, sections: sectionsFor(sections) };
    }
    const collection = kind === "album" ? await yt.getAlbum(id) : await yt.getPlaylist(id);
    const { title, subtitle, thumbnail, album } = collection;
    const tracks = kind === "album" ? originals.completeAlbum({
      title, artist: album?.artists.map((artist) => artist.name).join(", ") || subtitle,
      tracks: collection.tracks,
    }, originalTracks) : collection.tracks;
    return {
      title, subtitle, thumbnail,
      sections: sectionsFor([{ title: "Tracks", tracks, items: [] }, ...(album?.sections ?? [])]),
    };
  });
  return c.json(page);
});

// AVPlayer can perform several byte-range requests for one item. Give it a
// short-lived opaque URL so Supabase credentials never travel with audio requests.
const streams = new Map();
const streamKeysByTrack = new Map();
const maxStreams = 256;
const maxAge = 60 * 60_000;

function pruneStreams(now) {
  for (const [key, stream] of streams) {
    if (stream.expires <= now) {
      streams.delete(key);
      if (streamKeysByTrack.get(stream.trackId) === key) streamKeysByTrack.delete(stream.trackId);
    }
  }
}

app.get("/catalog/stream/:id", async (c) => {
  const { id } = c.req.param();
  const isOriginal = /^original:\d+$/.test(id);
  if (!isOriginal && !/^[\w-]{11}$/.test(id))
    return c.json({ message: "This track is not in the music catalog." }, 400);
  const original = isOriginal
    ? originalTracks.find((track) => `original:${track.id}` === id)
    : originals.originalOf({
      title: (c.req.query("title") ?? "").slice(0, 300),
      artist: (c.req.query("artist") ?? "").slice(0, 300),
      duration: Number(c.req.query("duration")) || 0,
    }, originalTracks);
  if (original?.url.startsWith(originals.ORIGINALS)) return c.json({ url: original.url, gain: 1 });
  if (isOriginal) return c.json({ message: "This original is no longer available." }, 404);

  const now = Date.now();
  const existingKey = streamKeysByTrack.get(id);
  const existing = existingKey ? streams.get(existingKey) : undefined;
  if (existing && existing.expires > now + 60_000) {
    streams.delete(existingKey);
    streams.set(existingKey, existing);
    return c.json({ url: `/audio/${existingKey}`, gain: existing.gain });
  }

  const { url, gain, expiresAt } = await (await youtube()).getStream(id, "aac");
  const resolvedNow = Date.now();
  const expires = Math.min(expiresAt ?? Infinity, resolvedNow + maxAge);
  pruneStreams(resolvedNow);
  while (streams.size >= maxStreams) {
    const oldestKey = streams.keys().next().value;
    const oldest = streams.get(oldestKey);
    streams.delete(oldestKey);
    if (oldest && streamKeysByTrack.get(oldest.trackId) === oldestKey) {
      streamKeysByTrack.delete(oldest.trackId);
    }
  }
  const key = randomUUID();
  streams.set(key, { trackId: id, url, gain, expires });
  streamKeysByTrack.set(id, key);
  return c.json({ url: `/audio/${key}`, gain });
});

app.get("/audio/:key", async (c) => {
  const key = c.req.param("key");
  const stream = streams.get(key);
  if (!stream || stream.expires <= Date.now()) {
    if (stream) {
      streams.delete(key);
      if (streamKeysByTrack.get(stream.trackId) === key) streamKeysByTrack.delete(stream.trackId);
    }
    return c.text("Playback link expired.", 404);
  }
  streams.delete(key);
  streams.set(key, stream);
  const range = c.req.header("Range");
  const response = await proxy(stream.url, {
    headers: range ? { Range: range } : undefined,
    signal: c.req.raw.signal,
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});

app.onError((error, c) => {
  // Upstream exceptions can contain signed URLs or request headers.
  console.error(`Catalog request failed: ${error.name}`);
  return c.json({ message: "The music service could not complete the request. Try again shortly." }, 502);
});

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 3001) }, ({ port }) => {
  console.log(`Mellya catalog listening on port ${port}`);
});
