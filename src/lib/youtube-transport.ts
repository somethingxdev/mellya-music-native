// Browser preview and standalone Node tools. Xcode builds use swiftytube-transport.ts.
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

let visitorData: string | undefined;
export type CatalogRequest = { query?: string; browseId?: string; params?: string; continuation?: string };

export async function ytPost(endpoint: "search" | "browse", body: CatalogRequest, signal: AbortSignal): Promise<Record<string, unknown>> {
  const url = new URL(`${INNERTUBE_BASE}/${endpoint}`);
  url.searchParams.set("prettyPrint", "false");
  const response = await fetch(url.href, {
    method: "POST", headers: WEB_HEADERS,
    body: JSON.stringify({ context: { client: { ...WEB_REMIX_CLIENT, visitorData } }, ...body }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
  });
  if (!response.ok) throw new Error(`YouTube Music returned HTTP ${response.status}.`);
  const json = await response.json();
  if (typeof json?.responseContext?.visitorData === "string") visitorData = json.responseContext.visitorData;
  return json;
}
