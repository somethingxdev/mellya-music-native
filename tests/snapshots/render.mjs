import { build } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const output = process.argv[2];
if (!output) throw new Error("Usage: node tests/snapshots/render.mjs OUTPUT_DIRECTORY");
const dir = await mkdtemp(path.join(tmpdir(), "mellya-snapshots-"));
try {
  await build({
    configFile: false, envFile: false, logLevel: "silent", plugins: [svelte()],
    resolve: { conditions: ["svelte-custom-renderer", "browser"] },
    build: { outDir: dir, minify: false, lib: { entry: "tests/snapshots/scenes.mjs", formats: ["es"], fileName: () => "scenes.mjs" } },
  });
  const { snapshots } = await import(pathToFileURL(path.join(dir, "scenes.mjs")));
  await mkdir(output, { recursive: true });
  for (const [name, tree] of Object.entries(await snapshots()))
    await writeFile(path.join(output, `testPlayer.${name}.txt`), tree + "\n");
} finally { await rm(dir, { recursive: true, force: true }); }
