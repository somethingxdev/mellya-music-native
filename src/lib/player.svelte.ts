import type { SupabaseClient } from "@supabase/supabase-js";
import { nativeModule, type NativeTypes } from "@sveltenative/swiftui/native";
import { playCatalogTrack, type Track } from "./catalog";

export const playback = nativeModule("playback");

class Player {
  state = $state.raw<NativeTypes.PlaybackState>();
  current = $derived(this.state?.tracks[this.state.index ?? -1]);
  opening = $state<string>();
  error = $state("");
  #request?: AbortController;

  connect() {
    const controller = new AbortController();
    const unsubscribe = playback.on("changed", (state) => { this.state = state; });
    const stopProgress = playback.on("progress", (progress) => {
      if (this.state) this.state = { ...this.state, ...progress };
    });
    void playback.snapshot(controller.signal).then(
      (snapshot) => { this.state ??= snapshot; },
      (error: Error) => { if (!controller.signal.aborted) this.error = error.message; },
    );
    return () => {
      unsubscribe();
      stopProgress();
      controller.abort();
      this.cancel();
    };
  }

  cancel() {
    this.#request?.abort();
    this.#request = undefined;
    this.opening = undefined;
  }

  async command(action: () => Promise<void>) {
    this.cancel();
    this.error = "";
    try {
      await action();
    } catch (error) {
      this.error = error instanceof Error ? error.message : "Playback is unavailable.";
    }
  }

  async select(api: SupabaseClient | null, track: Track, queue?: Track[]) {
    this.cancel();
    const request = new AbortController();
    this.#request = request;
    this.opening = track.id;
    this.error = "";
    try {
      await playCatalogTrack(api, track, request.signal, queue);
      return !request.signal.aborted;
    } catch (error) {
      if (!request.signal.aborted) this.error = error instanceof Error ? error.message : "Could not play this track.";
      return false;
    } finally {
      if (this.#request === request) {
        this.opening = undefined;
        this.#request = undefined;
      }
    }
  }
}

export const player = new Player();
