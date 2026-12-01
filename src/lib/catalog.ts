import type { SupabaseClient } from "@supabase/supabase-js";
import { nativeModule, type NativeTypes } from "@sveltenative/swiftui/native";
import { forDirectPlayback, knownOriginal } from "./originals";
import {
  isVideoClipThumbnail,
  searchArtist as ytSearchArtist,
  ytGetCatalogPage,
  ytGetExplore,
  ytGetFeedPage,
  ytSearchTracks,
} from "./youtube";

const catalogUrl = import.meta.env.VITE_MELLYA_CATALOG_URL;
export const customCatalogServer = Boolean(catalogUrl);

export type Track = NativeTypes.PlaybackTrack;
type Stream = { url: string; gain: number; userAgent?: string };

export type CatalogItem = {
  kind: "album" | "playlist" | "artist" | "category";
  id: string;
  title: string;
  subtitle?: string;
  thumbnail?: string;
  color?: string;
};
export type Shelf = { id: string; title: string; tracks: Track[]; items: CatalogItem[] };
export type FeedPage = { page: number; sections: Shelf[]; nextPage: number | null };
export type ExplorePage = { genres: Shelf[] | null; charts: Shelf[] | null };
export type CatalogPage = { title?: string; subtitle?: string; thumbnail?: string; sections: Shelf[] };

async function fetchWithToken(url: string, accessToken: string, signal: AbortSignal) {
  return fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.any([signal, AbortSignal.timeout(35_000)]),
  });
}

async function catalogRequest<T>(api: SupabaseClient | null, path: string, signal: AbortSignal) {
  if (!catalogUrl) throw new Error("The music catalog is not configured in this build.");
  const url = new URL(path, catalogUrl);
  if (url.protocol !== "https:") throw new Error("The music catalog needs an HTTPS URL.");
  if (!api) throw new Error("Sign in to use the music catalog.");

  const { data, error } = await api.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("Sign in to use the music catalog.");

  let response = await fetchWithToken(url.href, data.session.access_token, signal);
  if (response.status === 401 && !signal.aborted) {
    const { data: refreshed } = await api.auth.refreshSession();
    if (refreshed.session) {
      response = await fetchWithToken(url.href, refreshed.session.access_token, signal);
    }
  }

  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(body?.message ?? `The music service returned HTTP ${response.status}.`);
  if (body === null) throw new Error("The music service returned an invalid response.");
  return body as T;
}

export function searchTracks(api: SupabaseClient | null, query: string, signal: AbortSignal) {
  if (!catalogUrl) return ytSearchTracks(query, signal);
  return catalogRequest<Track[]>(api, `/catalog/search?q=${encodeURIComponent(query)}`, signal);
}

export function albumCover(url?: string | null) {
  return url && !isVideoClipThumbnail(url) ? url : null;
}

const songTitle = (title: string) => title.replace(/\s*[(\[]official (?:music )?(?:video|audio)[)\]]/gi, "").trim();

export async function findAlbumCover(api: SupabaseClient | null, track: Track, signal: AbortSignal) {
  const title = songTitle(track.title), artist = track.artist?.trim();
  if (!artist || !title) return null;
  const songs = await searchTracks(api, `${artist} ${title}`, signal);
  return albumCover(songs.find(song => albumCover(song.thumbnail) &&
    song.artist?.trim().toLowerCase() === artist.toLowerCase() &&
    songTitle(song.title).toLowerCase() === title.toLowerCase())?.thumbnail);
}

export async function searchArtist(api: SupabaseClient | null, query: string, signal: AbortSignal) {
  if (!catalogUrl) return ytSearchArtist(query, signal);
  const { artist } = await catalogRequest<{ artist: CatalogItem | null }>(
    api, `/catalog/search/artist?q=${encodeURIComponent(query)}`, signal,
  );
  return artist ?? undefined;
}

export function getExplore(api: SupabaseClient | null, signal: AbortSignal) {
  if (!catalogUrl) return ytGetExplore(signal);
  return catalogRequest<ExplorePage>(api, "/catalog/explore", signal);
}

export function getFeedPage(api: SupabaseClient | null, page: number, signal: AbortSignal) {
  if (!catalogUrl) return ytGetFeedPage(page, signal);
  return catalogRequest<FeedPage>(api, `/catalog/feed/${page}`, signal);
}

export async function getCatalogPage(api: SupabaseClient | null, item: CatalogItem, signal: AbortSignal): Promise<CatalogPage> {
  if (!catalogUrl) return ytGetCatalogPage(item, signal);
  return catalogRequest<CatalogPage>(
    api,
    `/catalog/pages/${item.kind}/${encodeURIComponent(item.id)}`,
    signal,
  );
}

export function genreArtwork(title: string) {
  if (!catalogUrl) return "";
  const file = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "default";
  return new URL(`/art/genres/${file}.webp`, catalogUrl).href;
}

async function streamFor(api: SupabaseClient | null, track: Track, signal: AbortSignal): Promise<Stream> {
  const params = new URLSearchParams({
    title: track.title,
    artist: track.artist ?? "",
    duration: String(track.duration),
  });
  const path = `/catalog/stream/${encodeURIComponent(track.id)}?${params}`;
  const stream = await catalogRequest<Stream>(api, path, signal);
  return {
    url: new URL(stream.url, catalogUrl).href,
    gain: stream.gain,
    userAgent: "",
  };
}

export function canPlayTrack(track: Track) {
  return /^[\w-]{11}$/.test(track.id) || knownOriginal(track.id) || (customCatalogServer && /^original:\d+$/.test(track.id));
}

export async function playCatalogTrack(
  api: SupabaseClient | null,
  track: Track,
  signal: AbortSignal,
  queue?: Track[],
) {
  if (signal.aborted) return;
  if (!canPlayTrack(track)) throw new Error("This track is unavailable in this catalog.");
  const available = queue?.filter(canPlayTrack) ?? [];
  const index = available.includes(track) ? available.indexOf(track) : available.findIndex((entry) => entry.id === track.id);
  const tracks = index < 0 ? [track] : available;
  const startIndex = Math.max(0, index);

  const playback = nativeModule("playback");
  if (!catalogUrl) {
    await playback.playYouTube(tracks.map(forDirectPlayback), startIndex, signal);
    return;
  }
  const stream = await streamFor(api, track, signal);
  if (signal.aborted) return;
  await playback.setQueue(tracks, startIndex, stream.url, stream.gain, stream.userAgent ?? "");
}

export function connectPlaybackBridge(api: SupabaseClient | null) {
  const playback = nativeModule("playback");
  const pending = new Map<string, AbortController>();

  const unsubscribe = playback.on("needSource", (track) => {
    pending.get(track.id)?.abort();
    const controller = new AbortController();
    pending.set(track.id, controller);

    void streamFor(api, track, controller.signal).then(
      async (stream) => {
        if (controller.signal.aborted) return;
        pending.delete(track.id);
        await playback.resolveSource(track.id, stream.url, stream.gain, stream.userAgent ?? "");
      },
      async (error: unknown) => {
        if (controller.signal.aborted) return;
        pending.delete(track.id);
        const text = error instanceof Error ? error.message : "Could not load track.";
        await playback.failSource(track.id, text);
      },
    );
  });

  return () => {
    unsubscribe();
    for (const controller of pending.values()) controller.abort();
    pending.clear();
  };
}
