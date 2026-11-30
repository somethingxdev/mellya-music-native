import type { CatalogItem, CatalogPage, ExplorePage, FeedPage, Shelf, Track } from "./catalog";

const INNERTUBE_BASE = "https://music.youtube.com/youtubei/v1";
const WEB_REMIX_CLIENT = {
  clientName: "WEB_REMIX",
  clientVersion: "1.20260401.01.00",
  hl: "en",
  gl: "US",
};
const WEB_HEADERS = {
  "Content-Type": "application/json",
  "Origin": "https://music.youtube.com",
  "Referer": "https://music.youtube.com/",
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36",
};

const PLAYER_CLIENTS = [
  {
    headerId: "5",
    userAgent: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
    client: {
      clientName: "IOS",
      clientVersion: "20.10.4",
      deviceMake: "Apple",
      deviceModel: "iPhone16,2",
      osName: "iPhone",
      osVersion: "18.3.2.22D82",
      hl: "en",
      gl: "US",
    },
  },
  {
    headerId: "28",
    userAgent:
      "com.google.android.apps.youtube.vr.oculus/1.62.27 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
    client: {
      clientName: "ANDROID_VR",
      clientVersion: "1.62.27",
      deviceMake: "Oculus",
      deviceModel: "Quest 3",
      androidSdkVersion: 32,
      osName: "Android",
      osVersion: "12L",
      hl: "en",
      gl: "US",
    },
  },
] as const;

const SONGS_SEARCH_PARAMS = "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D";

type JsonObject = Record<string, unknown>;
type TextRun = { text?: string; navigationEndpoint?: JsonObject };
type Thumbnail = { url?: string; width?: number; height?: number };

let cachedVisitorData: string | undefined;
const feedContinuations = new Map<number, { token: string; visitorData?: string }>();

function asRecord(value: unknown): JsonObject | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : undefined;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function runsOf(node: unknown): TextRun[] {
  const obj = asRecord(node);
  return asArray(obj?.runs).map((run) => (asRecord(run) ?? {}) as TextRun);
}

function textOf(node: unknown): string {
  const obj = asRecord(node);
  if (typeof obj?.simpleText === "string") return obj.simpleText;
  return runsOf(node)
    .map((run) => run.text ?? "")
    .join("")
    .trim();
}

function normalizeThumbnailUrl(url: string): string {
  const normalized = url.startsWith("//") ? `https:${url}` : url;
  try {
    const parsed = new URL(normalized);
    if (parsed.hostname.endsWith(".googleusercontent.com") || parsed.hostname === "googleusercontent.com") {
      return normalized.replace(/=w(\d+)-h\1([^&]*)$/, "=w544-h544$2");
    }
  } catch {
    // Keep original URL if malformed.
  }
  return normalized;
}

export function isVideoClipThumbnail(url?: string | null): boolean {
  if (!url) return false;
  try {
    const { hostname } = new URL(url);
    return hostname === "ytimg.com" || hostname.endsWith(".ytimg.com");
  } catch {
    return url.includes("ytimg.com");
  }
}

function pickThumbnail(node: unknown): string | undefined {
  const direct = asArray(asRecord(node)?.thumbnails) as Thumbnail[];
  const nested = asArray(
    asRecord(asRecord(asRecord(node)?.musicThumbnailRenderer)?.thumbnail)?.thumbnails,
  ) as Thumbnail[];
  const list = nested.length ? nested : direct;
  if (!list.length) return undefined;
  const square = list.filter(
    (item) => (item.width ?? 0) > 0 && (item.height ?? 0) > 0 && Math.abs((item.width ?? 0) - (item.height ?? 0)) <= 2,
  );
  const pool = square.length ? square : list;
  const best = [...pool].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
  const url = best?.url;
  if (!url) return undefined;
  return normalizeThumbnailUrl(url);
}

function parseDuration(label: string): number {
  const match = /(\d+):(\d{2})(?::(\d{2}))?/.exec(label);
  if (!match) return 0;
  if (match[3] !== undefined) {
    return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

function argbToHex(colorValue: unknown): string | undefined {
  if (typeof colorValue !== "number" || !Number.isFinite(colorValue)) return undefined;
  const rgb = (colorValue >>> 0) & 0xffffff;
  return `#${rgb.toString(16).padStart(6, "0")}`;
}

function browseKindOf(browseId: string, pageType?: string): CatalogItem["kind"] | undefined {
  if (pageType === "MUSIC_PAGE_TYPE_ALBUM" || browseId.startsWith("MPREb")) return "album";
  if (pageType === "MUSIC_PAGE_TYPE_ARTIST" || browseId.startsWith("UC")) return "artist";
  if (
    pageType === "MUSIC_PAGE_TYPE_PLAYLIST" ||
    browseId.startsWith("VL") ||
    browseId.startsWith("RDCLAK")
  ) {
    return "playlist";
  }
  if (browseId === "FEmusic_moods_and_genres_category") return "category";
  return undefined;
}

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

function parseResponsiveTrack(renderer: unknown): Track | undefined {
  const r = asRecord(renderer);
  if (!r) return undefined;

  const playlistItemData = asRecord(r.playlistItemData);
  const overlayWatch = asRecord(
    asRecord(
      asRecord(
        asRecord(asRecord(r.overlay)?.musicItemThumbnailOverlayRenderer)?.content,
      )?.musicPlayButtonRenderer,
    )?.playNavigationEndpoint,
  );
  const firstColumnRuns = runsOf(
    asRecord(asArray(r.flexColumns)[0])?.musicResponsiveListItemFlexColumnRenderer
      ? asRecord(asRecord(asArray(r.flexColumns)[0])?.musicResponsiveListItemFlexColumnRenderer)
          ?.text
      : undefined,
  );
  const titleWatch = firstColumnRuns[0]?.navigationEndpoint;
  const watchEndpoint =
    asRecord(asRecord(titleWatch)?.watchEndpoint) ??
    asRecord(asRecord(overlayWatch)?.watchEndpoint) ??
    asRecord(asRecord(r.navigationEndpoint)?.watchEndpoint);

  const id =
    (typeof playlistItemData?.videoId === "string" && playlistItemData.videoId) ||
    (typeof watchEndpoint?.videoId === "string" && watchEndpoint.videoId) ||
    "";
  if (!id) return undefined;

  const title = firstColumnRuns.map((run) => run.text ?? "").join("").trim();
  if (!title) return undefined;

  const flexCols = asArray(r.flexColumns).map((col) =>
    asRecord(asRecord(col)?.musicResponsiveListItemFlexColumnRenderer)?.text,
  );
  const secondaryRuns = runsOf(flexCols[1]);
  const secondaryParts = secondaryRuns
    .map((run) => (run.text ?? "").trim())
    .filter((part) => part && part !== "•" && part !== "·" && part !== ",");

  let duration = 0;
  const fixedCol = asRecord(asArray(r.fixedColumns)[0]);
  const fixedText = textOf(
    asRecord(fixedCol?.musicResponsiveListItemFixedColumnRenderer)?.text,
  );
  if (fixedText) duration = parseDuration(fixedText);

  const artistParts: string[] = [];
  for (const run of secondaryRuns) {
    const text = (run.text ?? "").trim();
    if (!text || text === "•" || text === "·" || text === ",") continue;
    if (/^\d+:\d{2}(?::\d{2})?$/.test(text)) {
      if (!duration) duration = parseDuration(text);
      continue;
    }
    if (/^\d+(?:\.\d+)?[KMB]?\s+plays?$/i.test(text)) continue;
    const pageType = asRecord(
      asRecord(asRecord(asRecord(run.navigationEndpoint)?.browseEndpoint)
        ?.browseEndpointContextSupportedConfigs)?.browseEndpointContextMusicConfig,
    )?.pageType;
    if (pageType === "MUSIC_PAGE_TYPE_ALBUM") continue;
    if (
      pageType === "MUSIC_PAGE_TYPE_ARTIST" ||
      (!run.navigationEndpoint && artistParts.length === 0 && secondaryParts.length > 0)
    ) {
      if (!/^(Song|Video|Single|EP|Album)$/i.test(text)) artistParts.push(text);
    }
  }

  const artist =
    artistParts.length > 0
      ? artistParts.join(", ")
      : secondaryParts.find(
          (part) =>
            !/^\d+:\d{2}(?::\d{2})?$/.test(part) &&
            !/^\d+(?:\.\d+)?[KMB]?\s+plays?$/i.test(part) &&
            !/^(Song|Video|Single|EP|Album)$/i.test(part),
        ) ?? null;

  return {
    id,
    title,
    artist,
    duration,
    thumbnail: pickThumbnail(r.thumbnail) ?? null,
  };
}

function parseResponsiveCatalogItem(renderer: unknown): CatalogItem | undefined {
  const r = asRecord(renderer);
  if (!r) return undefined;
  const nav = asRecord(r.navigationEndpoint);
  const browse = asRecord(nav?.browseEndpoint);
  const browseId = typeof browse?.browseId === "string" ? browse.browseId : undefined;
  if (!browseId) return undefined;

  const pageType = asRecord(
    asRecord(browse?.browseEndpointContextSupportedConfigs)?.browseEndpointContextMusicConfig,
  )?.pageType;
  const kind = browseKindOf(browseId, typeof pageType === "string" ? pageType : undefined);
  if (!kind) return undefined;

  const flexCols = asArray(r.flexColumns).map((col) =>
    asRecord(asRecord(col)?.musicResponsiveListItemFlexColumnRenderer)?.text,
  );
  const title = textOf(flexCols[0]);
  if (!title) return undefined;
  const subtitle = textOf(flexCols[1]) || undefined;

  return {
    kind,
    id: browseId,
    title,
    subtitle,
    thumbnail: pickThumbnail(r.thumbnail),
  };
}

function parseTwoRowItem(renderer: unknown): { track?: Track; item?: CatalogItem } {
  const r = asRecord(renderer);
  if (!r) return {};
  const title = textOf(r.title);
  if (!title) return {};
  const subtitle = textOf(r.subtitle) || undefined;
  const thumbnail = pickThumbnail(r.thumbnailRenderer);

  const nav =
    asRecord(r.navigationEndpoint) ??
    asRecord(runsOf(r.title)[0]?.navigationEndpoint);

  const watch = asRecord(nav?.watchEndpoint);
  if (typeof watch?.videoId === "string" && watch.videoId) {
    const artist = subtitle
      ? subtitle.split("•")[0]?.trim() || subtitle
      : null;
    return {
      track: {
        id: watch.videoId,
        title,
        artist,
        duration: 0,
        thumbnail: thumbnail ?? null,
      },
    };
  }

  const browse = asRecord(nav?.browseEndpoint);
  const browseId = typeof browse?.browseId === "string" ? browse.browseId : undefined;
  if (!browseId) return {};

  const pageType = asRecord(
    asRecord(browse?.browseEndpointContextSupportedConfigs)?.browseEndpointContextMusicConfig,
  )?.pageType;
  const kind = browseKindOf(browseId, typeof pageType === "string" ? pageType : undefined);
  if (!kind) return {};

  return {
    item: {
      kind,
      id: browseId,
      title,
      subtitle,
      thumbnail,
    },
  };
}

function parseNavButton(renderer: unknown): CatalogItem | undefined {
  const r = asRecord(renderer);
  if (!r) return undefined;
  const title = textOf(r.buttonText);
  if (!title) return undefined;
  const browse = asRecord(asRecord(r.clickCommand)?.browseEndpoint);
  const browseId = typeof browse?.browseId === "string" ? browse.browseId : "";
  const params = typeof browse?.params === "string" ? browse.params : "";
  if (!browseId) return undefined;

  const id = params ? `${browseId}:${params}` : browseId;
  const color = argbToHex(asRecord(r.solid)?.leftStripeColor);
  return {
    kind: "category",
    id,
    title,
    color,
  };
}

function parseShelf(entry: unknown, index: number): Shelf | undefined {
  const obj = asRecord(entry);
  if (!obj) return undefined;

  const carousel = asRecord(obj.musicCarouselShelfRenderer);
  const grid = asRecord(obj.gridRenderer);
  const shelf = asRecord(obj.musicShelfRenderer);
  const playlistShelf = asRecord(obj.musicPlaylistShelfRenderer);

  const renderer = carousel ?? grid ?? shelf ?? playlistShelf;
  if (!renderer) return undefined;

  const header = asRecord(renderer.header);
  const headerNode =
    asRecord(header?.musicCarouselShelfBasicHeaderRenderer) ??
    asRecord(header?.gridHeaderRenderer) ??
    asRecord(header?.musicShelfHeaderRenderer);
  const title = textOf(headerNode?.title ?? renderer.title);

  const rawItems = asArray(renderer.contents ?? renderer.items);
  const tracks: Track[] = [];
  const items: CatalogItem[] = [];

  for (const child of rawItems) {
    const childObj = asRecord(child);
    if (!childObj) continue;

    if (childObj.musicResponsiveListItemRenderer) {
      const track = parseResponsiveTrack(childObj.musicResponsiveListItemRenderer);
      if (track) {
        tracks.push(track);
      } else {
        const item = parseResponsiveCatalogItem(childObj.musicResponsiveListItemRenderer);
        if (item) items.push(item);
      }
    } else if (childObj.musicTwoRowItemRenderer) {
      const parsed = parseTwoRowItem(childObj.musicTwoRowItemRenderer);
      if (parsed.track) tracks.push(parsed.track);
      if (parsed.item) items.push(parsed.item);
    } else if (childObj.musicNavigationButtonRenderer) {
      const cat = parseNavButton(childObj.musicNavigationButtonRenderer);
      if (cat) items.push(cat);
    }
  }

  const dedupTracks = uniqueById(tracks);
  const dedupItems = uniqueById(items);
  if (!dedupTracks.length && !dedupItems.length) return undefined;

  return {
    id: JSON.stringify([title, index, dedupTracks[0]?.id, dedupItems[0]?.id]),
    title,
    tracks: dedupTracks,
    items: dedupItems,
  };
}

function sectionListFrom(data: JsonObject): JsonObject | undefined {
  const cont = asRecord(asRecord(data.continuationContents)?.sectionListContinuation);
  if (cont) return cont;
  const single = asRecord(asRecord(data.contents)?.singleColumnBrowseResultsRenderer);
  if (single) {
    const tab = asRecord(asRecord(asArray(single.tabs)[0])?.tabRenderer);
    return asRecord(asRecord(tab?.content)?.sectionListRenderer);
  }
  return undefined;
}

function parseSections(sectionList: JsonObject | undefined): Shelf[] {
  const contents = asArray(sectionList?.contents);
  const shelves: Shelf[] = [];
  for (const [index, entry] of contents.entries()) {
    const shelf = parseShelf(entry, index);
    if (shelf) shelves.push(shelf);
  }
  return shelves;
}

function continuationFrom(sectionList: JsonObject | undefined): string | undefined {
  const first = asRecord(asArray(sectionList?.continuations)[0]);
  const next = asRecord(first?.nextContinuationData);
  return typeof next?.continuation === "string" ? next.continuation : undefined;
}

async function ytPost(
  endpoint: string,
  body: JsonObject,
  signal: AbortSignal,
  query?: Record<string, string>,
): Promise<JsonObject> {
  const url = new URL(`${INNERTUBE_BASE}/${endpoint}`);
  url.searchParams.set("prettyPrint", "false");
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, value);
    }
  }

  const response = await fetch(url.href, {
    method: "POST",
    headers: WEB_HEADERS,
    body: JSON.stringify({
      context: {
        client: {
          ...WEB_REMIX_CLIENT,
          ...(cachedVisitorData ? { visitorData: cachedVisitorData } : {}),
        },
      },
      ...body,
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
  });
  const json = (await response.json().catch(() => null)) as JsonObject | null;
  if (!response.ok || !json) {
    throw new Error(`YouTube Music returned HTTP ${response.status}.`);
  }
  const visitorData = asRecord(json.responseContext)?.visitorData;
  if (typeof visitorData === "string" && visitorData) {
    cachedVisitorData = visitorData;
  }
  return json;
}

const resolvedAlbumTracks = new Map<string, { id: string; thumbnail: string } | null>();

function cleanSongTitle(title: string): string {
  return title
    .replace(/\s*[\[(](?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|lyrics|hd|4k|visualizer)[\])]/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export async function ytResolveAlbumTrack(track: Track, signal: AbortSignal): Promise<Track> {
  if (track.thumbnail && !isVideoClipThumbnail(track.thumbnail)) return track;
  const cached = resolvedAlbumTracks.get(track.id);
  if (cached !== undefined) {
    return cached ? { ...track, id: cached.id, thumbnail: cached.thumbnail } : track;
  }

  const cleanTitle = cleanSongTitle(track.title);
  if (!cleanTitle) return track;
  const query = track.artist ? `${cleanTitle} ${track.artist}` : cleanTitle;

  try {
    const data = await ytPost("search", { query, params: SONGS_SEARCH_PARAMS }, signal);
    const tabbed = asRecord(asRecord(data.contents)?.tabbedSearchResultsRenderer);
    const tab = asRecord(asRecord(asArray(tabbed?.tabs)[0])?.tabRenderer);
    const sectionList = asRecord(asRecord(tab?.content)?.sectionListRenderer);
    const candidates = parseSections(sectionList)
      .flatMap((shelf) => shelf.tracks)
      .filter((candidate) => candidate.thumbnail && !isVideoClipThumbnail(candidate.thumbnail));

    const trackArtist = track.artist?.toLowerCase().trim();
    const match =
      candidates.find((candidate) => {
        const candTitle = cleanSongTitle(candidate.title);
        const titleMatches = candTitle === cleanTitle || candTitle.includes(cleanTitle) || cleanTitle.includes(candTitle);
        if (!titleMatches) return false;
        if (!trackArtist || !candidate.artist) return true;
        const candArtist = candidate.artist.toLowerCase();
        return candArtist.includes(trackArtist) || trackArtist.includes(candArtist);
      }) ??
      candidates.find((candidate) => {
        const candTitle = cleanSongTitle(candidate.title);
        return candTitle === cleanTitle || candTitle.includes(cleanTitle) || cleanTitle.includes(candTitle);
      });

    if (match?.thumbnail) {
      const resolved = { id: match.id, thumbnail: match.thumbnail };
      resolvedAlbumTracks.set(track.id, resolved);
      return { ...track, id: resolved.id, thumbnail: resolved.thumbnail };
    }
    resolvedAlbumTracks.set(track.id, null);
  } catch {
    // Keep original track if search resolution fails.
  }
  return track;
}

async function enrichTracksWithAlbumArt(tracks: Track[], signal: AbortSignal): Promise<Track[]> {
  const result = [...tracks];
  const indices = result
    .map((track, index) => (!track.thumbnail || isVideoClipThumbnail(track.thumbnail) ? index : -1))
    .filter((index) => index >= 0)
    .slice(0, 12);
  if (!indices.length) return result;

  const limit = 4;
  let cursor = 0;
  const worker = async () => {
    while (cursor < indices.length && !signal.aborted) {
      const idx = indices[cursor++];
      result[idx] = await ytResolveAlbumTrack(result[idx], signal);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, indices.length) }, worker));
  return result;
}

async function enrichShelvesWithAlbumArt(shelves: Shelf[], signal: AbortSignal): Promise<Shelf[]> {
  return Promise.all(
    shelves.map(async (shelf) => ({
      ...shelf,
      tracks: await enrichTracksWithAlbumArt(shelf.tracks, signal),
    })),
  );
}

export async function ytSearchTracks(query: string, signal: AbortSignal): Promise<Track[]> {
  const data = await ytPost(
    "search",
    { query, params: SONGS_SEARCH_PARAMS },
    signal,
  );
  const tabbed = asRecord(asRecord(data.contents)?.tabbedSearchResultsRenderer);
  const tab = asRecord(asRecord(asArray(tabbed?.tabs)[0])?.tabRenderer);
  const sectionList = asRecord(asRecord(tab?.content)?.sectionListRenderer);
  const shelves = parseSections(sectionList);
  const tracks = shelves.flatMap((shelf) => shelf.tracks);
  if (tracks.length) return uniqueById(tracks).slice(0, 50);

  const fallback = await ytPost("search", { query }, signal);
  const fbTabbed = asRecord(asRecord(fallback.contents)?.tabbedSearchResultsRenderer);
  const fbTab = asRecord(asRecord(asArray(fbTabbed?.tabs)[0])?.tabRenderer);
  const fbSectionList = asRecord(asRecord(fbTab?.content)?.sectionListRenderer);
  return uniqueById(parseSections(fbSectionList).flatMap((shelf) => shelf.tracks)).slice(0, 50);
}

export async function ytGetExplore(signal: AbortSignal): Promise<ExplorePage> {
  const [genresResult, exploreResult] = await Promise.allSettled([
    ytPost("browse", { browseId: "FEmusic_moods_and_genres" }, signal),
    ytPost("browse", { browseId: "FEmusic_explore" }, signal),
  ]);

  if (genresResult.status === "rejected" && exploreResult.status === "rejected") {
    throw exploreResult.reason;
  }

  const genres =
    genresResult.status === "fulfilled"
      ? parseSections(sectionListFrom(genresResult.value))
      : null;

  const rawCharts =
    exploreResult.status === "fulfilled"
      ? parseSections(sectionListFrom(exploreResult.value))
          .filter(
            (shelf) =>
              shelf.title !== "New music videos" &&
              (shelf.tracks.length > 0 ||
                shelf.items.some((item) => item.kind !== "category")),
          )
          .sort((a, b) => Number(b.tracks.length > 0) - Number(a.tracks.length > 0))
      : null;

  const charts = rawCharts ? await enrichShelvesWithAlbumArt(rawCharts, signal) : null;

  return { genres, charts };
}

export async function ytGetFeedPage(page: number, signal: AbortSignal): Promise<FeedPage> {
  let data: JsonObject;
  let visitorData: string | undefined;

  if (page <= 1) {
    feedContinuations.clear();
    data = await ytPost("browse", { browseId: "FEmusic_home" }, signal);
    const vd = asRecord(data.responseContext)?.visitorData;
    visitorData = typeof vd === "string" ? vd : cachedVisitorData;
  } else {
    const saved = feedContinuations.get(page);
    if (!saved) {
      return { page, sections: [], nextPage: null };
    }
    visitorData = saved.visitorData ?? cachedVisitorData;
    data = await ytPost(
      "browse",
      visitorData
        ? {
            context: {
              client: {
                ...WEB_REMIX_CLIENT,
                visitorData,
              },
            },
          }
        : {},
      signal,
      {
        ctoken: saved.token,
        continuation: saved.token,
        type: "next",
      },
    );
  }

  const sectionList = sectionListFrom(data);
  const rawSections = parseSections(sectionList).filter(
    (section) => section.title !== "Quick picks" && section.title !== "New music videos",
  );
  const sections = await enrichShelvesWithAlbumArt(rawSections, signal);
  const nextToken = continuationFrom(sectionList);
  const nextPage = nextToken && page < 10 ? page + 1 : null;
  if (nextPage && nextToken) {
    feedContinuations.set(nextPage, { token: nextToken, visitorData });
  }

  return { page, sections, nextPage };
}

function parseCategoryId(rawId: string): { browseId: string; params?: string } {
  const colon = rawId.indexOf(":");
  if (colon > 0) {
    return {
      browseId: rawId.slice(0, colon),
      params: rawId.slice(colon + 1) || undefined,
    };
  }
  return {
    browseId: "FEmusic_moods_and_genres_category",
    params: rawId,
  };
}

export async function ytGetCatalogPage(
  item: CatalogItem,
  signal: AbortSignal,
): Promise<CatalogPage> {
  if (item.kind === "category") {
    const target = parseCategoryId(item.id);
    const data = await ytPost(
      "browse",
      {
        browseId: target.browseId,
        ...(target.params ? { params: target.params } : {}),
      },
      signal,
    );
    return {
      title: item.title,
      sections: parseSections(sectionListFrom(data)),
    };
  }

  const data = await ytPost("browse", { browseId: item.id }, signal);

  if (item.kind === "artist") {
    const header = asRecord(data.header);
    const artistHeader =
      asRecord(header?.musicImmersiveHeaderRenderer) ??
      asRecord(header?.musicVisualHeaderRenderer);
    return {
      title: textOf(artistHeader?.title) || item.title,
      thumbnail: pickThumbnail(artistHeader?.thumbnail) ?? item.thumbnail,
      sections: parseSections(sectionListFrom(data)),
    };
  }

  const twoCol = asRecord(asRecord(data.contents)?.twoColumnBrowseResultsRenderer);
  if (twoCol) {
    const primaryList = asRecord(
      asRecord(asRecord(asArray(twoCol.tabs)[0])?.tabRenderer)?.content,
    )?.sectionListRenderer;
    const headerNode = asRecord(
      asRecord(asArray(asRecord(primaryList)?.contents)[0])?.musicResponsiveHeaderRenderer,
    );
    const secondaryList = asRecord(asRecord(twoCol.secondaryContents)?.sectionListRenderer);
    const sections = parseSections(secondaryList).map((shelf, index) =>
      index === 0 && !shelf.title ? { ...shelf, title: "Tracks" } : shelf,
    );

    const strapline = textOf(headerNode?.straplineTextOne);
    const sub = textOf(headerNode?.subtitle);
    const subtitle = [strapline, sub].filter(Boolean).join(" • ") || item.subtitle;
    const albumArtist = strapline || undefined;
    const albumThumbnail = pickThumbnail(headerNode?.thumbnail) ?? item.thumbnail;
    const normalizedSections =
      item.kind === "album"
        ? sections.map((shelf) => ({
            ...shelf,
            tracks: shelf.tracks.map((track) => ({
              ...track,
              artist: track.artist || albumArtist || null,
              thumbnail:
                track.thumbnail && !isVideoClipThumbnail(track.thumbnail)
                  ? track.thumbnail
                  : (albumThumbnail ?? track.thumbnail ?? null),
            })),
          }))
        : await enrichShelvesWithAlbumArt(sections, signal);

    return {
      title: textOf(headerNode?.title) || item.title,
      subtitle,
      thumbnail: albumThumbnail,
      sections: normalizedSections,
    };
  }

  return {
    title: item.title,
    subtitle: item.subtitle,
    thumbnail: item.thumbnail,
    sections: await enrichShelvesWithAlbumArt(parseSections(sectionListFrom(data)), signal),
  };
}

export async function ytGetStream(
  videoId: string,
  signal: AbortSignal,
): Promise<{ url: string; gain: number; userAgent: string }> {
  if (!/^[\w-]{11}$/.test(videoId)) {
    throw new Error("This track cannot be streamed directly.");
  }

  let lastReason = "Could not load audio stream from YouTube Music.";

  for (const cfg of PLAYER_CLIENTS) {
    const response = await fetch(`${INNERTUBE_BASE}/player?prettyPrint=false`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": cfg.userAgent,
        "X-YouTube-Client-Name": cfg.headerId,
        "X-YouTube-Client-Version": cfg.client.clientVersion,
      },
      body: JSON.stringify({
        context: { client: cfg.client },
        videoId,
        contentCheckOk: true,
        racyCheckOk: true,
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    });

    if (!response.ok) {
      lastReason = `YouTube Music returned HTTP ${response.status}.`;
      continue;
    }

    const data = (await response.json().catch(() => null)) as JsonObject | null;
    if (!data) continue;

    const status = asRecord(data.playabilityStatus);
    if (status?.status !== "OK") {
      if (typeof status?.reason === "string" && status.reason) {
        lastReason = status.reason;
      }
      continue;
    }

    const streaming = asRecord(data.streamingData);
    const formats = [
      ...asArray(streaming?.adaptiveFormats),
      ...asArray(streaming?.formats),
    ]
      .map(asRecord)
      .filter((entry): entry is JsonObject => Boolean(entry));

    const directMp4Audio = formats
      .filter(
        (format) =>
          typeof format.url === "string" &&
          typeof format.mimeType === "string" &&
          format.mimeType.startsWith("audio/mp4"),
      )
      .sort((a, b) => Number(b.bitrate ?? 0) - Number(a.bitrate ?? 0));

    const chosen =
      directMp4Audio.find((format) => format.itag === 140) ?? directMp4Audio[0];

    if (typeof chosen?.url === "string" && chosen.url) {
      const loudnessDb =
        typeof chosen.loudnessDb === "number"
          ? chosen.loudnessDb
          : typeof asRecord(asRecord(data.playerConfig)?.audioConfig)?.loudnessDb === "number"
            ? Number(asRecord(asRecord(data.playerConfig)?.audioConfig)?.loudnessDb)
            : 0;
      const gain =
        loudnessDb > 0
          ? Math.min(1, Math.max(0.1, Math.pow(10, -loudnessDb / 20)))
          : 1;
      return {
        url: chosen.url,
        gain,
        userAgent: cfg.userAgent,
      };
    }
  }

  throw new Error(lastReason);
}
