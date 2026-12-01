import { render } from "@sveltenative/swiftui/testing";
import { updateEnvironment } from "../../node_modules/@sveltenative/swiftui/dist/web/environment.js";
import MiniPlayer from "../../src/MiniPlayer.svelte";
import NowPlaying from "../../src/NowPlaying.svelte";
import { player } from "../../src/lib/player.svelte";
import { queryClient } from "../../src/lib/queries";

export async function snapshots() {
  updateEnvironment({ viewportWidth: 375, viewportHeight: 667, colorScheme: "dark", fontScale: 1.4 });
  player.state = {
    tracks: [{ id: "local-track", title: "Long title — Live at the Observatory (Extended edition)",
      artist: "The Example Ensemble", thumbnail: "https://example.invalid/art.jpg", duration: 200 }],
    index: 0, playing: true, repeatQueue: false, prepared: false, position: 100, duration: 200,
  };
  const mini = await render(MiniPlayer, { track: player.current, api: null, glass: true, onplayer() {}, ondrag() {} });
  const compact = mini.serialize();
  mini.unmount();
  const full = await render(NowPlaying, { api: null });
  const expanded = full.serialize();
  full.unmount();
  queryClient.clear();
  return { compact, expanded };
}
