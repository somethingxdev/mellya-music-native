import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { build } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

test("playing a catalog selection replaces the queue even when its first track is already playing", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "mellya-screen-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await build({
    configFile: false, envFile: false, logLevel: "silent", plugins: [svelte()],
    define: { "import.meta.env.VITE_MELLYA_CATALOG_URL": "undefined", "import.meta.env.VITE_SUPABASE_URL": "undefined" },
    resolve: { conditions: ["svelte-custom-renderer", "browser"] },
    build: { outDir: dir, minify: false, lib: { entry: "tests/app-screen.mjs", formats: ["es"], fileName: () => "app.mjs" } },
  });
  const track = { id: "dQw4w9WgXcQ", title: "First song", artist: "Test artist", duration: 200 };
  const next = { ...track, id: "kJQP7kiw5Fk", title: "Next song" };
  const calls = [];
  Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: { getItem: () => null } });
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  globalThis.__nativeCall = (id, _module, method, json) => {
    calls.push([method, JSON.parse(json)]);
    const result = method === "snapshot" ? { tracks: [track], index: 0, playing: true, duration: 200, position: 10 }
      : method === "lookup" ? { lines: [{time: 0, text: "Opening"}, {time: 8, text: "Second line"}, {time: 15, text: "Next line"}], instrumental: false } : null;
    queueMicrotask(() => globalThis.__svelteNativeReply(id, null, JSON.stringify(result), []));
  };
  const entries = [track, next].map(({ id, title }) => ({
    musicResponsiveListItemRenderer: {
      playlistItemData: { videoId: id },
      flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: title }] } } }],
    },
  }));
  t.mock.method(globalThis, "fetch", async () => Response.json({
    contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: {
      sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: entries } }] },
    } } }] } },
  }));
  const { App, render, queryClient, similar, seeds } = await import(pathToFileURL(path.join(dir, "app.mjs")));
  const sza = seeds.find(a => a.title === "SZA"), kendrick = seeds.find(a => a.title === "Kendrick Lamar");
  assert.deepEqual(similar(sza, [], [sza]), [kendrick]);
  const live = {kind: "artist", id: "live", title: "Live recommendation"};
  assert.deepEqual(similar(sza, [live, sza, live, {...live, kind: "album"}], [sza, kendrick]), [live]);
  const screen = await render(App);
  t.after(() => { screen.unmount(); queryClient.clear(); });
  await screen.tap(screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Open settings"));
  const darkRow = screen.getAllByName("btn").find(n => n.children.some(child => child.name === "hstack" && child.children.includes(screen.getByText("Dark"))));
  await screen.tap(darkRow);
  assert.equal(globalThis.localStorage.getItem("mode-watcher-mode"), "dark");
  await screen.dispatch(screen.getAllByName("sheet")[0], "presentedchange", false);
  const homeScroll = screen.getAllByName("scrollview")[0];
  assert.ok(!homeScroll.attributes.get("listens")?.includes("refresh"), "guest Home has no remote history to refresh");
  await screen.tap(screen.getByText("Jack Harlow"));
  const albumPlay = () => screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Play Jack Harlow");
  await t.waitFor(() => assert.ok(albumPlay())).catch(() => assert.fail(screen.serialize()));
  await screen.tap(albumPlay());
  const selection = calls.find(([name]) => name === "playYouTube");
  assert.deepEqual(selection?.[1][0].map(t => t.id), [track.id, next.id]);
  assert.equal(selection[1][1], 0);
  await t.waitFor(() => screen.getByTestId("expanded-player"));
  assert.equal(screen.getAllByName("airplaypicker").length, 1);
  assert.ok(!calls.some(([name]) => name === "lookup"));
  await screen.tap(screen.getByText("Show lyrics"));
  await t.waitFor(() => screen.getByText("Second line"));
  assert.ok(screen.getByText("Next line"));
  assert.ok(!screen.queryByText("Opening"));
  assert.deepEqual(calls.find(([name]) => name === "lookup")[1], ["Test artist", "First song", 200]);

  await screen.tap(screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Close player"));
  await screen.dispatch(screen.getAllByName("tabview")[0], "selectionchange", "search");
  const [tabs] = screen.getAllByName("tabview");
  const mini = screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Open player, First song, Test artist");
  await screen.tap(mini);
  assert.ok(screen.getByTestId("expanded-player"));
  const handle = screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Close player");
  await screen.dispatch(handle, "drag", { phase: "ended", translation: { x: 2, y: 80 } });
  assert.ok(!screen.queryByTestId("expanded-player"));
  assert.equal(screen.getAllByName("tabview")[0].id, tabs.id);
  assert.equal(tabs.attributes.get("selection"), "search");
});
