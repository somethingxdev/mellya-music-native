import type { CatalogItem } from "./catalog";
import picks from "../catalog/artist-picks.json";
import suggestions from "../catalog/onboarding-artists.json";

export const minArtists = 5;
export const seeds: CatalogItem[] = [
  ...picks.map(({ artist }) => ({ ...artist, kind: "artist" as const })),
  ...suggestions.map(artist => ({ ...artist, kind: "artist" as const })),
];
const neighbors: Record<string, string[]> = {
  "Jack Harlow": ["Kendrick Lamar", "Eminem"],
  Eminem: ["Kendrick Lamar", "Jack Harlow"],
  SZA: ["Kendrick Lamar"],
  "Kendrick Lamar": ["SZA", "Eminem"],
};

export function artists(value: unknown): CatalogItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.filter((a): a is CatalogItem => {
    if (!a || a.kind !== "artist" || typeof a.id !== "string" || !a.id || typeof a.title !== "string" || !a.title ||
      (a.thumbnail != null && typeof a.thumbnail !== "string") || seen.has(a.id)) return false;
    seen.add(a.id);
    return true;
  });
}

export function similar(seed: CatalogItem, live: CatalogItem[], picked: CatalogItem[]) {
  return artists([...live, ...seeds.filter(a => neighbors[seed.title]?.includes(a.title))])
    .filter(a => a.id !== seed.id && !picked.some(p => p.id === a.id)).slice(0, 8);
}
