import catalog from "./originals.json";
import type { Track } from "./catalog";

type Name = { artist: string; title: string };
const latin: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "j", к: "k",
  л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c",
  ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "ju", я: "ja",
};
const normalize = (s: string) => s.toLowerCase().replace(/['’ʼ]/g, "").replace(/[а-яё]/g, c => latin[c])
  .replace(/shch/g, "sch").replace(/kh/g, "h").replace(/ts/g, "c").replace(/y/g, "j")
  .match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? "";
const key = (s: string) => normalize(s.replace(/\(.*?\)|\[.*?\]/g, " ").replace(/[*#%$]+/g, "qqq"));
const mask = (s: string) => new RegExp("^" + s.replaceAll("qqq", "[\\p{L}\\p{N}]*") + "$", "u");
const versions = [
  "reacts?|reaction|реакци\\p{L}*", "review|обзор\\p{L}*|разбор\\p{L}*|tutorial|урок\\p{L}*|аккорд\\p{L}*|на\\s+гитаре",
  "interview|интервью|podcast|подкаст\\p{L}*", "live|лайв|concert|концерт\\p{L}*", "cover|кавер\\p{L}*",
  "karaoke|караоке|instrumental|инструментал\\p{L}*|минус\\p{L}*", "slowed|reverb|замедл\\p{L}*",
  "sped\\s?up|speed\\s?up|nightcore|ускор\\p{L}*", "8d", "bass\\s?boost\\p{L}*", "remix|ремикс\\p{L}*|mashup|м[эе]шап\\p{L}*", "snippet|сниппет\\p{L}*",
].map(s => new RegExp(`(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`, "iu"));

const byId = new Map(catalog.map(row => [row.id, row.file ?? row.id]));
type Candidate = { name: Name; title: string; pattern?: RegExp; file: string; duration?: number };
const byTitle = new Map<string, Candidate[]>(), masked: Candidate[] = [];
function buildIndex() {
  for (const row of catalog) for (const name of row.was ? [row, row.was] : [row]) {
    const title = key(name.title);
    const candidate = { name, title, file: row.file ?? row.id, duration: row.duration };
    if (title.includes("qqq")) masked.push({ ...candidate, pattern: mask(title) });
    else {
      const entries = byTitle.get(title) ?? [];
      entries.push(candidate);
      byTitle.set(title, entries);
    }
  }
}

export function originalFile(track: Track) {
  if (track.id.startsWith("original:")) return byId.get(track.id.slice(9));
  if (!track.artist || !track.title) return;
  if (!byTitle.size) buildIndex();
  const title = key(track.title), pattern = title.includes("qqq") ? mask(title) : undefined;
  const tokens = new Set(normalize(track.artist).split(" ").filter(Boolean));
  const exact = pattern ? [...byTitle.values()].flat().filter(c => pattern.test(c.title)) : byTitle.get(title) ?? [];
  let best: Candidate | undefined, distance = Infinity;
  for (const c of [...exact, ...masked.filter(c => c.title === title || c.pattern?.test(title))]) {
    if (!normalize(c.name.artist).split(" ").some(w => tokens.has(w)) ||
        versions.some(re => re.test(c.name.title) !== re.test(track.title))) continue;
    const delta = c.duration && track.duration ? Math.abs(c.duration - track.duration) : Infinity;
    if (!best || delta < distance) { best = c; distance = delta; }
  }
  return best?.file;
}

export const knownOriginal = (id: string) => id.startsWith("original:") && byId.has(id.slice(9));
export function forDirectPlayback(track: Track): Track {
  const file = originalFile(track);
  if (!file && !track.originalFile) return track;
  return { ...track, originalFile: file };
}
