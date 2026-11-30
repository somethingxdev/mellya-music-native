<script lang="ts">
  import { onMount } from "svelte";
  import { nativeModule, type NativeTypes } from "swiftui-svelte/native";
  import Cover from "./catalog/Cover.svelte";

  const playback = nativeModule("playback");
  let playbackState = $state.raw<NativeTypes.PlaybackState>();
  let problem = $state("");
  let scrubbing = $state(false);
  let scrubValue = $state(0);
  const current = $derived(playbackState?.tracks[playbackState.index ?? -1]);
  const canAdvance = $derived(
    !!playbackState && (playbackState.index ?? -1) + 1 < playbackState.tracks.length,
  );
  const canGoBack = $derived(
    !!playbackState && (playbackState.index ?? -1) >= 0 && playbackState.tracks.length > 0,
  );
  const displayPosition = $derived(
    scrubbing
      ? scrubValue
      : Math.min(playbackState?.position ?? 0, playbackState?.duration || Number.MAX_SAFE_INTEGER),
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
    const whole = Math.max(0, Math.floor(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  }
</script>

<navstack>
  <screen title="Player">
    <list>
      <sectionview header="Now playing">
        {#if current}
          <hstack maxwidth="infinity" padding={{ vertical: 8 }}>
            <spacer />
            <Cover src={current.thumbnail} size={200} radius={14} />
            <spacer />
          </hstack>
        {/if}
        <txt font="title2" weight="semibold" lines={1}>{current?.title ?? "Choose a track"}</txt>
        {#if current?.artist}<txt color="secondary">{current.artist}</txt>{/if}
        {#if current && playbackState}
          {#if playbackState.duration > 0}
            <slider
              min={0}
              max={playbackState.duration}
              value={displayPosition}
              oninput={(value) => {
                scrubbing = true;
                scrubValue = value;
              }}
              onchange={(value) => {
                scrubbing = false;
                void run(() => playback.seek(value));
              }}
            />
            <hstack>
              <txt font="caption" color="secondary">{time(displayPosition)}</txt>
              <spacer />
              <txt font="caption" color="secondary">{time(playbackState.duration)}</txt>
            </hstack>
          {/if}
          {#if playbackState.prepared}
            <txt font="caption" color="secondary">Next track queued in the player</txt>
          {/if}
        {/if}
        {#if problem || playbackState?.error}
          <txt color="red">{problem || playbackState?.error}</txt>
        {/if}
        <hstack spacing={12} maxwidth="infinity" padding={{ vertical: 4 }}>
          <btn variant="plain" width={44} height={44} disabled={!canGoBack} a11ylabel="Previous track"
            pressed={{ opacity: 0.72 }} onclick={() => run(() => playback.previous())}>
            <sfsymbol name="backward.fill" size={22} a11yhidden />
          </btn>
          <spacer />
          <btn
            variant="plain"
            width={44}
            height={44}
            disabled={!playbackState?.tracks.length}
            a11ylabel={playbackState?.playing ? "Pause" : "Play"}
            pressed={{ opacity: 0.72 }}
            onclick={() => run(() => playback.toggle())}
          >
            <sfsymbol name={playbackState?.playing ? "pause.fill" : "play.fill"} size={30} a11yhidden />
          </btn>
          <spacer />
          <btn variant="plain" width={44} height={44} disabled={!canAdvance} a11ylabel="Next track"
            pressed={{ opacity: 0.72 }} onclick={() => run(() => playback.next())}>
            <sfsymbol name="forward.fill" size={22} a11yhidden />
          </btn>
        </hstack>
      </sectionview>
      <sectionview header="Queue">
        {#each playbackState?.tracks ?? [] as track, index (`${index}:${track.id}`)}
          <btn onclick={() => run(() => playback.play(index))}>
            <hstack>
              <txt weight={index === playbackState?.index ? "semibold" : "regular"} lines={1}>{track.title}</txt>
              <spacer />
              {#if track.duration > 0}<txt color="secondary">{time(track.duration)}</txt>{/if}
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
