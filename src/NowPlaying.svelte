<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { env } from "swiftui-svelte/env";
  import { playback, player } from "./lib/player.svelte";
  import { canPlayTrack } from "./lib/catalog";
  import LikeButton from "./catalog/LikeButton.svelte";
  import Cover from "./catalog/Cover.svelte";
  import { coverRadius, darkColors as colors, displayFont } from "./catalog/style";

  let { api, userId, onclose }: { api: SupabaseClient | null; userId?: string; onclose: () => void } = $props();

  const playbackState = $derived(player.state);
  const problem = $derived(player.error);
  let scrubbing = $state(false);
  let scrubValue = $state(0);
  let showQueue = $state(false);

  const currentIndex = $derived(playbackState?.index ?? -1);
  const current = $derived(playbackState?.tracks[currentIndex]);
  const nextTrack = $derived(
    currentIndex >= 0 ? playbackState?.tracks[currentIndex + 1] : undefined,
  );
  const playing = $derived(playbackState?.playing ?? false);
  const canAdvance = $derived(
    !!playbackState && currentIndex + 1 < playbackState.tracks.length,
  );
  const canGoBack = $derived(
    !!playbackState && currentIndex >= 0 && playbackState.tracks.length > 0,
  );
  const duration = $derived(playbackState?.duration ?? 0);
  const displayPosition = $derived(
    scrubbing
      ? scrubValue
      : Math.min(playbackState?.position ?? 0, duration > 0 ? duration : Number.MAX_SAFE_INTEGER),
  );
  // Leave room for the track title and playback controls on short screens.
  const contentWidth = $derived(Math.min(420, env.viewportWidth - 40));
  const artSize = $derived(Math.min(contentWidth, Math.max(160, env.viewportHeight - 456)));

  function run(action: () => Promise<void>) {
    return player.command(action);
  }

  function formatTime(seconds: number) {
    const whole = Math.max(0, Math.floor(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  }
</script>

<vstack colorscheme="dark" spacing={0} maxwidth="infinity" maxheight="infinity"
  background={colors.page} tint={colors.accent}>
    <hstack spacing={12} padding={{ horizontal: 20, top: 18, bottom: 8 }} maxwidth="infinity">
      <btn variant="plain" width={44} height={44}
        pressed={{ opacity: 0.72 }} onclick={onclose} a11ylabel="Close player">
        <sfsymbol name="chevron.down" size={18} weight="semibold" color={colors.foreground} a11yhidden />
      </btn>
      <spacer />
      <txt font="subheadline" weight="semibold" color={colors.foreground} a11ytraits="header">
        {showQueue ? "Up Next" : "Now Playing"}
      </txt>
      <spacer />
      <btn
        variant="plain"
        width={44}
        height={44}
        pressed={{ opacity: 0.72 }}
        onclick={() => (showQueue = !showQueue)}
        a11ylabel={showQueue ? "Show player" : "Show queue"}
      >
        <sfsymbol
          name={showQueue ? "music.note" : "list.bullet"}
          size={18}
          weight="semibold"
          color={showQueue ? colors.accent : colors.foreground}
          a11yhidden
        />
      </btn>
    </hstack>

    {#if showQueue}
      <scrollview maxheight="infinity" indicators={false}>
        <vstack alignment="leading" spacing={4} padding={{ horizontal: 16, top: 8, bottom: 32 }} maxwidth="infinity">
          {#each playbackState?.tracks ?? [] as track, index (`${index}:${track.id}`)}
            {@const active = index === currentIndex}
            <btn
              variant="plain"
              onclick={() => {
                void run(() => playback.play(index));
                showQueue = false;
              }}
              a11ylabel={`Play ${track.title}${track.artist ? `, ${track.artist}` : ""}`}
              a11ytraits={active ? "selected" : undefined}
            >
              <hstack
                spacing={12}
                padding={{ horizontal: 12, vertical: 8 }}
                pressed={{ opacity: 0.72 }}
                maxwidth="infinity"
                framealignment="leading"
              >
                <Cover src={track.thumbnail} size={46} />
                <vstack alignment="leading" spacing={2} maxwidth="infinity" framealignment="leading">
                  <txt
                    font="subheadline"
                    weight="semibold"
                    color={active ? colors.accent : colors.foreground}
                    lines={1}
                  >{track.title}</txt>
                  {#if track.artist}
                    <txt font="footnote" color={colors.caption} lines={1}>
                      {track.artist}
                    </txt>
                  {/if}
                </vstack>
                {#if active}
                  <sfsymbol
                    name={playing ? "waveform" : "pause.fill"}
                    size={16}
                    color={colors.accent}
                    effect={playing ? "variableColor" : undefined}
                    a11yhidden
                  />
                {:else if track.duration > 0}
                  <txt font="caption" design="monospaced" color={colors.caption}>
                    {formatTime(track.duration)}
                  </txt>
                {/if}
              </hstack>
            </btn>
          {:else}
            <txt color={colors.caption} padding={16}>The queue is empty.</txt>
          {/each}
          <btn disabled={!playbackState?.tracks.length && !player.opening} onclick={() => run(() => playback.clear())}>Clear queue</btn>
          <btn onclick={() => run(() => playback.reset())}>Load demo tones</btn>
        </vstack>
      </scrollview>
    {:else}
      <scrollview maxheight="infinity" indicators={false}>
        <vstack
          alignment="center"
          spacing={20}
          padding={{ horizontal: 20, top: 12, bottom: 24 }}
          maxwidth="infinity"
        >
          <Cover src={current?.thumbnail} size={artSize} radius={coverRadius} symbol="waveform" />

          <vstack alignment="leading" spacing={4} width={contentWidth} framealignment="leading">
            <txt font="title" fontname={displayFont} color={colors.foreground} lines={2}>
              {current?.title ?? "Nothing playing"}
            </txt>
            {#if current?.artist}
              <txt font="body" color={colors.caption} lines={1}>
                {current.artist}
              </txt>
            {/if}
          </vstack>

          {#if api && userId && current && !current.id.startsWith("demo-") && canPlayTrack(current)}
            {#key `${userId}:${current.id}`}<LikeButton {api} {userId} track={current} />{/key}
          {/if}
          {#if problem || playbackState?.error}
            <txt font="footnote" color="red" width={contentWidth} framealignment="leading">
              {problem || playbackState?.error}
            </txt>
          {/if}

          <vstack spacing={4} width={contentWidth}>
            {#if current && duration > 0}
              <slider
                min={0}
                max={duration}
                value={displayPosition}
                a11ylabel="Playback position"
                oninput={(value) => {
                  scrubbing = true;
                  scrubValue = value;
                }}
                onchange={(value) => {
                  scrubbing = false;
                  void run(() => playback.seek(value));
                }}
              />
              <hstack maxwidth="infinity">
                <txt font="caption" design="monospaced" color={colors.caption}>
                  {formatTime(displayPosition)}
                </txt>
                <spacer />
                <txt font="caption" design="monospaced" color={colors.caption}>
                  {formatTime(duration)}
                </txt>
              </hstack>
            {:else if current}
              <progressview />
            {/if}
          </vstack>

          <hstack spacing={30} alignment="center">
            <btn
              variant="plain"
              width={52}
              height={52}
              disabled={!canGoBack}
              pressed={{ scale: 0.88, opacity: 0.72 }}
              onclick={() => run(() => playback.previous())}
              a11ylabel="Previous track"
            >
              <sfsymbol name="backward.end.fill" size={25} color={colors.foreground} a11yhidden />
            </btn>

            <btn
              variant="plain"
              width={76}
              height={76}
              disabled={!playbackState?.tracks.length}
              pressed={{ scale: 0.9, opacity: 0.78 }}
              onclick={() => run(() => playback.toggle())}
              a11ylabel={playing ? "Pause" : "Play"}
            >
              <sfsymbol
                name={playing ? "pause.circle.fill" : "play.circle.fill"}
                size={72}
                color={colors.foreground}
                a11yhidden
              />
            </btn>

            <btn
              variant="plain"
              width={52}
              height={52}
              disabled={!canAdvance}
              pressed={{ scale: 0.88, opacity: 0.72 }}
              onclick={() => run(() => playback.next())}
              a11ylabel="Next track"
            >
              <sfsymbol name="forward.end.fill" size={25} color={colors.foreground} a11yhidden />
            </btn>
          </hstack>

          {#if nextTrack}
            <btn variant="plain" minheight={44} maxwidth={contentWidth} pressed={{ opacity: 0.72 }}
              onclick={() => (showQueue = true)} a11ylabel={`Up next: ${nextTrack.title}`}>
              <hstack spacing={6}>
                <sfsymbol name="text.line.first.and.arrowtriangle.forward" size={12} color={colors.caption} a11yhidden />
                <txt font="footnote" color={colors.caption} lines={1}>
                  {playbackState?.prepared ? "Queued: " : "Up next: "}{nextTrack.title}
                </txt>
              </hstack>
            </btn>
          {/if}
        </vstack>
      </scrollview>
    {/if}
</vstack>
