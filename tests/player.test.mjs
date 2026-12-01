import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./module.mjs";

test("a late selection cannot open the old player or restore a cleared queue", async () => {
  const pending = [];
  const { player } = await loadModule("../src/lib/player.svelte.ts", {
    "@sveltenative/swiftui/native": { nativeModule: () => ({}) },
    "./catalog": { playCatalogTrack: (_, track, signal) => new Promise((resolve) => pending.push({ track, signal, resolve })) },
  });
  const first = player.select(null, { id: "A" });
  const second = player.select(null, { id: "B" });
  assert.equal(pending[0].signal.aborted, true);
  assert.equal(player.opening, "B");
  pending[1].resolve();
  assert.equal(await second, true);
  pending[0].resolve();
  assert.equal(await first, false);
  const third = player.select(null, { id: "C" });
  await player.command(async () => {});
  assert.equal(pending[2].signal.aborted, true);
  pending[2].resolve();
  assert.equal(await third, false);
  assert.equal(player.opening, undefined);
});
