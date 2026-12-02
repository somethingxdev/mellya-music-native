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
    define: { "import.meta.env.VITE_MELLYA_CATALOG_URL": "undefined", "import.meta.env.VITE_SUPABASE_URL": '"https://test.supabase.co"', "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": '"sb_publishable_test"' },
    resolve: { conditions: ["svelte-custom-renderer", "browser"],
      alias: [{ find: /^\.\/youtube-transport\.ts$/, replacement: path.resolve("src/lib/swiftytube-transport.ts") }] },
    build: { outDir: dir, minify: false, lib: { entry: "tests/app-screen.mjs", formats: ["es"], fileName: () => "app.mjs" } },
  });
  const track = { id: "dQw4w9WgXcQ", title: "First song", artist: "Test artist", duration: 200 };
  const next = { ...track, id: "kJQP7kiw5Fk", title: "Next song" };
  const calls = [];
  Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: { getItem: () => null } });
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  const storage = new Map();
  globalThis.__nativeCall = (id, module, method, json) => {
    calls.push([method, JSON.parse(json)]);
    const [key, value] = JSON.parse(json);
    if (module === "secureStorage" && method === "set") storage.set(key, value);
    const result = module === "secureStorage" && method === "get" ? storage.get(key) ?? null
      : module === "music" && method === "catalog" ? JSON.stringify(catalogPage)
      : method === "snapshot" ? { tracks: [track], index: 0, playing: true, duration: 200, position: 10 }
      : method === "lookup" ? { lines: [{time: 0, text: "Opening"}, {time: 8, text: "Second line"}, {time: 15, text: "Next line"}], instrumental: false } : null;
    queueMicrotask(() => globalThis.__svelteNativeReply(id, null, JSON.stringify(result), []));
  };
  const entries = [track, next].map(({ id, title }) => ({
    musicResponsiveListItemRenderer: {
      playlistItemData: { videoId: id },
      flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: title }] } } }],
    },
  }));
  const account = { id: "00000000-0000-4000-8000-000000000001", email: "listener@example.com", user_metadata: { mellya_artists: [] } };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url).includes("/auth/v1/token")) return Response.json({ user: account, token_type: "bearer", access_token: "test.token.value", refresh_token: "refresh", expires_in: 3600 });
    if (String(url).includes("/auth/v1/user")) {
      account.user_metadata = JSON.parse(init.body).data;
      return Response.json(account);
    }
    if (String(url).includes("/rest/v1/")) return Response.json([]);
    throw new Error(`Unexpected network request: ${url}`);
  });
  const catalogPage = {
    contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: {
       sectionListRenderer: { contents: [
         { musicShelfRenderer: { title: { runs: [{ text: "Top songs" }] }, contents: entries } },
         { musicShelfRenderer: { title: { runs: [{ text: "Albums" }] }, contents: [2021, 2026].map(year => ({
           musicTwoRowItemRenderer: {
             title: { runs: [{ text: `Release ${year}` }] }, subtitle: { runs: [{ text: `Album • ${year}` }] },
             navigationEndpoint: { browseEndpoint: { browseId: `MPREb${year}` } },
           },
         })) } },
       ] },
    } } }] } },
  };
  const { App, render, queryClient, similar, seeds } = await import(pathToFileURL(path.join(dir, "app.mjs")));
  const sza = seeds.find(a => a.title === "SZA"), kendrick = seeds.find(a => a.title === "Kendrick Lamar");
  assert.deepEqual(similar(sza, [], [sza]), [kendrick]);
  const live = {kind: "artist", id: "live", title: "Live recommendation"};
  assert.deepEqual(similar(sza, [live, sza, live, {...live, kind: "album"}], [sza, kendrick]), [live]);
  const screen = await render(App);
  t.after(() => { screen.unmount(); queryClient.clear(); });
  await t.waitFor(() => assert.equal(screen.getAllByName("securefield").length, 1));
  assert.equal(screen.getAllByName("tabview").length, 0);
  await screen.dispatch(screen.getAllByName("textfield")[0], "input", account.email);
  await screen.dispatch(screen.getAllByName("securefield")[0], "input", "test-password");
  await screen.tap(screen.getByTestId("auth-submit"));
  await t.waitFor(() => screen.getByText("Choose your artists"));
  for (const artist of seeds.slice(0, 5)) {
    await screen.tap(screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === `Choose ${artist.title}`));
    if (artist === seeds[3]) {
      const next = screen.getAllByName("btn").find(n => n.children.some(c => c.children?.includes(screen.getByText("Continue · 4 selected"))));
      assert.equal(next.attributes.get("disabled"), true);
      assert.equal(screen.getAllByName("tabview").length, 0);
    }
  }
  await screen.tap(screen.getByText("Continue · 5 selected"));
  await t.waitFor(() => assert.equal(screen.getAllByName("tabview").length, 1));
  assert.equal(account.user_metadata.mellya_artists.length, 5);
  await screen.tap(screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Open settings"));
  assert.ok(screen.getByText("Signed in as"));
  await screen.tap(screen.getByText("Done"));
  await screen.tap(screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Open Jack Harlow"));
  const albumPlay = () => screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Play Jack Harlow");
  await t.waitFor(() => assert.ok(albumPlay())).catch(() => assert.fail(screen.serialize()));
  const tree = screen.serialize();
  assert.ok(calls.some(([method, args]) => method === "catalog" && args[0] === "browse" && args[1] === seeds[0].id));
  assert.ok(tree.indexOf("Latest release") >= 0 && tree.indexOf("Latest release") < tree.indexOf("Top songs"));
  assert.ok(tree.slice(tree.indexOf("Latest release"), tree.indexOf("Top songs")).includes("Release 2026"));
  await screen.tap(albumPlay());
  const selection = calls.find(([name]) => name === "playYouTube");
  assert.deepEqual(selection?.[1][0].map(t => t.id), [track.id, next.id]);
  assert.equal(selection[1][1], 0);
  await t.waitFor(() => screen.getByTestId("expanded-player"));
  assert.ok(screen.getAllByName("airplaypicker").some(n => n.attributes.get("a11ylabel") === "Choose audio output"));
  assert.ok(!calls.some(([name]) => name === "lookup"));
  await screen.tap(screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Lyrics"));
  await t.waitFor(() => screen.getByText("Second line"));
  assert.ok(screen.getByText("Next line"));
  assert.ok(screen.getByText("Opening"));
  assert.ok(screen.getAllByName("fullscreencover").length);
  assert.deepEqual(calls.find(([name]) => name === "lookup")[1], ["Test artist", "First song", 200]);

  await screen.tap(screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Back to player"));
  assert.equal(screen.getAllByName("fullscreencover").length, 0);
  assert.ok(screen.getByTestId("expanded-player"));
  await screen.tap(screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Close player"));
  await screen.dispatch(screen.getAllByName("tabview")[0], "selectionchange", "search");
  const [tabs] = screen.getAllByName("tabview");
  const mini = screen.getAllByName("btn").find(n => n.attributes.get("a11ylabel") === "Open player, First song, Test artist");
  await screen.tap(mini);
  assert.ok(screen.getByTestId("expanded-player"));
  await screen.dispatch(screen.getAllByName("fullscreencover")[0], "presentedchange", false);
  assert.ok(!screen.queryByTestId("expanded-player"));
  assert.equal(screen.getAllByName("tabview")[0].id, tabs.id);
  assert.equal(tabs.attributes.get("selection"), "search");
});
