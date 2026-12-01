import { nativeModule } from "@sveltenative/swiftui/native";
import type { CatalogRequest } from "./youtube-transport.ts";

const music = nativeModule("music");

export async function ytPost(endpoint: "browse" | "search", body: CatalogRequest, signal: AbortSignal): Promise<Record<string, unknown>> {
  const json = await music.catalog(endpoint, body.query ?? body.browseId ?? "", body.params ?? "", body.continuation ?? "", signal);
  return JSON.parse(json);
}
