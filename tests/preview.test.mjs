import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./module.mjs";

test("repeat queue wraps after the last demo tone only while enabled", async () => {
  const { PreviewPlayback } = await loadModule("../preview/playback.ts", {});
  const player = new PreviewPlayback(() => {});
  const original = globalThis.Audio;
  let audio;
  globalThis.Audio = function () {
    audio = { async play() {}, pause() {}, load() {}, removeAttribute() {} };
    return audio;
  };
  try {
    player.call("reset", []);
    player.call("toggleRepeat", []);
    player.call("play", [1]);
    audio.onended();
    assert.equal(player.call("snapshot", []).index, 0);
    player.call("toggleRepeat", []);
    player.call("next", []);
    await Promise.resolve();
    audio.onended();
    assert.equal(player.call("snapshot", []).playing, false);
  } finally {
    if (original) globalThis.Audio = original;
    else delete globalThis.Audio;
  }
});

test("history counts playback once, ignores seeks and keeps a late source paused", async () => {
  const { PreviewPlayback } = await loadModule("../preview/playback.ts", {});
  const events = [];
  const player = new PreviewPlayback((name, data) => events.push([name, data]));
  const tracks = ["first", "second"].map((id) => ({ id, title: id, duration: 120 }));
  const audio = {
    duration: 120, currentTime: 0,
    async play() {}, pause() {}, load() {}, removeAttribute() {},
  };
  const original = globalThis.Audio;
  globalThis.Audio = function () { return audio; };
  try {
    player.call("setQueue", [tracks, 0, "https://example.invalid/first", 1]);
    await Promise.resolve();
    player.call("seek", [75]);
    for (let i = 0; i < 40; i++) {
      audio.currentTime++;
      audio.ontimeupdate();
    }
    assert.deepEqual(events.filter(([name]) => name === "listened"), [["listened", tracks[0]]]);
    player.call("next", []);
    player.call("toggle", []);
    player.call("resolveSource", ["second", "https://example.invalid/second", 1]);
    assert.equal(player.call("snapshot", []).playing, false);
    player.call("toggle", []);
    await Promise.resolve();
    assert.equal(player.call("snapshot", []).playing, true);
  } finally {
    if (original) globalThis.Audio = original;
    else delete globalThis.Audio;
  }
});
