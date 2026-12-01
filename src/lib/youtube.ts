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
  const flexCols = asArray(r.flexColumns).map((col) =>
    asRecord(asRecord(col)?.musicResponsiveListItemFlexColumnRenderer)?.text,
  );
  const firstColumnRuns = runsOf(flexCols[0]);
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

function searchShelves(data: JsonObject) {
  const tabbed = asRecord(asRecord(data.contents)?.tabbedSearchResultsRenderer);
  const tab = asRecord(asRecord(asArray(tabbed?.tabs)[0])?.tabRenderer);
  const sectionList = asRecord(asRecord(tab?.content)?.sectionListRenderer);
  return parseSections(sectionList);
}

export async function searchArtist(query: string, signal: AbortSignal) {
  const data = await ytPost("search", { query, params: "EgWKAQIgAWoKEAkQBRAKEAMQBA%3D%3D" }, signal);
  const needle = query.trim().toLowerCase();
  return searchShelves(data).flatMap((shelf) => shelf.items)
    .find((item) => item.kind === "artist" && item.title.toLowerCase().includes(needle));
}

function searchResults(data: JsonObject) {
  return uniqueById(searchShelves(data).flatMap((shelf) => shelf.tracks)).slice(0, 50);
}

export async function ytSearchTracks(query: string, signal: AbortSignal): Promise<Track[]> {
  const songs = searchResults(await ytPost("search", { query, params: SONGS_SEARCH_PARAMS }, signal));
  return songs.length ? songs : searchResults(await ytPost("search", { query }, signal));
}

export async function ytTopArtists(signal: AbortSignal) {
  const data = await ytPost("browse", { browseId: "FEmusic_charts" }, signal);
  return uniqueById(parseSections(sectionListFrom(data)).flatMap((shelf) =>
    shelf.items.filter((item) => item.kind === "artist"))).slice(0, 12);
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

  const charts =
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
  const sections = parseSections(sectionList).filter(
    (section) => section.title !== "Quick picks" && section.title !== "New music videos",
  );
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
        : sections;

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
    sections: parseSections(sectionListFrom(data)),
  };
}
