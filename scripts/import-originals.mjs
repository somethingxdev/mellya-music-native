// Refresh from music-client's generated catalog. Ship metadata, not audio files.
import { readFileSync, writeFileSync } from "node:fs";
const rows = JSON.parse(readFileSync(process.argv[2] ?? "../music-client/src/lib/core/uncensored.json", "utf8"));
const entries = rows.map(({ id, artist, title, duration, was, url }) => {
  const file = /^https:\/\/raw\.githubusercontent\.com\/Hazzz895\/FckCensorData\/refs\/heads\/main\/tracks\/(\d+)$/.exec(url)?.[1];
  if (!file || !/^\d+$/.test(id) || !title || !artist) throw new Error(`Invalid original: ${id}`);
  return JSON.stringify({ id, artist, title, duration, was, file: file === id ? undefined : file });
});
writeFileSync(new URL("../src/lib/originals.json", import.meta.url), `[\n${entries.join(",\n")}\n]\n`);
