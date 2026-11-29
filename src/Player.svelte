<script lang="ts">
  import { onMount } from "svelte";
  import { nativeModule, type NativeTypes } from "swiftui-svelte/native";

  const playback = nativeModule("playback");
  let playbackState = $state.raw<NativeTypes.PlaybackState>();
  let problem = $state("");
  const current = $derived(playbackState?.tracks[playbackState.index ?? -1]);
  const canAdvance = $derived(
    !!playbackState && (playbackState.index ?? -1) + 1 < playbackState.tracks.length,
  );

  onMount(() => {
    let subscribed = true;
    const unsubscribe = playback.on("changed", (next) => (playbackState = next));
    void playback.snapshot().then(
      (snapshot) => {
        if (subscribed) playbackState ??= snapshot;
      },
      (error: unknown) => {
        if (subscribed) problem = message(error);
      },
    );
    return () => {
      subscribed = false;
      unsubscribe();
    };
  });

  function message(error: unknown) {
    return error instanceof Error ? error.message : "Playback is unavailable.";
  }

  async function run(action: () => Promise<void>) {
    problem = "";
    try {
      await action();
    } catch (error) {
      problem = message(error);
    }
  }

  function time(seconds: number) {
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  }
</script>

<navstack>
  <screen title="Player">
    <list>
      <sectionview header="Now playing">
        <txt font="title2" weight="semibold">{current?.title ?? "Choose a track"}</txt>
        {#if current && playbackState}
          <progressview value={playbackState.position} max={current.duration} />
          <txt color="secondary">{time(playbackState.position)} / {time(current.duration)}</txt>
          {#if playbackState.prepared}
            <txt font="caption" color="secondary">Next track queued in the player</txt>
          {/if}
        {/if}
        {#if problem || playbackState?.error}
          <txt color="red">{problem || playbackState?.error}</txt>
        {/if}
        <btn
          disabled={!playbackState?.tracks.length}
          onclick={() => run(() => playback.toggle())}
        >{playbackState?.playing ? "Pause" : "Play"}</btn>
        <btn disabled={!canAdvance} onclick={() => run(() => playback.next())}>Next</btn>
      </sectionview>
      <sectionview header="Demo queue">
        {#each playbackState?.tracks ?? [] as track, index (track.id)}
          <btn onclick={() => run(() => playback.play(index))}>
            <hstack>
              <txt>{track.title}</txt>
              <spacer />
              <txt color="secondary">{time(track.duration)}</txt>
            </hstack>
          </btn>
        {/each}
        {#if playbackState && !playbackState.tracks.length}
          <txt color="secondary">The queue is empty.</txt>
        {/if}
        <btn disabled={!playbackState?.tracks.length} onclick={() => run(() => playback.clear())}>Clear queue</btn>
        <btn disabled={!playbackState} onclick={() => run(() => playback.reset())}>Reset demo</btn>
      </sectionview>
    </list>
  </screen>
</navstack>
