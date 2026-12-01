import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./module.mjs";

test("queue edits preserve the paused item and position and replace the prepared successor", async (t) => {
  const { PreviewPlayback } = await loadModule("../preview/playback.ts", {});
  const p = new PreviewPlayback(() => {});
  const first = {id: "first", title: "First", duration: 60};
  const second = {...first, id: "second"}, insert = {...first, id: "insert"};
  const audio = { currentTime: 0, duration: 60, play: async () => {}, pause() {}, load() {}, removeAttribute() {} };
  const previous = globalThis.Audio;
  globalThis.Audio = function () { return audio; };
  t.after(() => { if (previous) globalThis.Audio = previous; else delete globalThis.Audio; });
  p.call("enqueue", [first, false, false]);
  assert.equal(p.call("snapshot", []).playing, false);
  p.call("setQueue", [[first, second], 0, "https://example.invalid/first", 1]);
  await Promise.resolve();
  p.call("seek", [50]);
  audio.ontimeupdate();
  p.call("resolveSource", ["second", "https://example.invalid/second", 1]);
  assert.equal(p.call("snapshot", []).prepared, true);
  p.call("toggle", []);
  p.call("enqueue", [insert, true, false]);
  p.call("enqueue", [first, false, false]);
  const state = p.call("snapshot", []);
  assert.deepEqual(state.tracks.map(t => t.id), ["first", "insert", "second", "first"]);
  assert.deepEqual([state.index, state.position, state.playing, state.prepared], [0, 50, false, false]);
  p.call("next", []);
  assert.equal(p.call("snapshot", []).tracks[p.call("snapshot", []).index].id, "insert");
});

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
