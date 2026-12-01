import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { loadModule } from "./module.mjs";

test("Liked and History use account-scoped reads and writes compatible with the web library", async () => {
  const requests = [];
  const row = { track_id: "kJQP7kiw5Fk", title: "Track", artist: "", thumbnail: null, duration: 122 };
  const api = createClient("https://example.invalid", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, init) => {
      requests.push({ url: new URL(url), method: init.method, body: init.body && JSON.parse(init.body) });
      return init.method === "GET" ? Response.json([{ ...row, id: 23, played_at: "2026-01-01T12:00:00Z" }])
        : new Response(null, { status: 204 });
    } },
  });
  const library = await loadModule("../src/lib/library.ts", {
    "@supabase/supabase-js": { createClient }, "@sveltenative/swiftui/native": { secureStorage: {} },
  });
  const [entry] = await library.libraryPage(api, "alice", "history", 0, new AbortController().signal);
  assert.equal(entry.key, 23);
  assert.equal(entry.track.id, row.track_id);
  assert.equal(requests[0].url.searchParams.get("skipped"), "eq.false");
  assert.equal(requests[0].url.searchParams.get("user_id"), "eq.alice");
  await library.recordListen(api, "alice", entry.track);
  await library.setLiked(api, "alice", entry.track, true);
  await library.setLiked(api, "alice", entry.track, false);
  assert.deepEqual(requests[1].body, { ...row, user_id: "alice", skipped: false });
  assert.deepEqual(requests[2].body, { ...row, user_id: "alice" });
  assert.equal(requests[3].method, "DELETE");
  assert.equal(requests[3].url.searchParams.get("user_id"), "eq.alice");
  assert.equal(requests[3].url.searchParams.get("track_id"), `eq.${row.track_id}`);
});
