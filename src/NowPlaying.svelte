<script lang="ts">
  import { onMount } from "svelte";
  import { env } from "swiftui-svelte/env";
  import { nativeModule, type NativeTypes } from "swiftui-svelte/native";
  import Cover from "./catalog/Cover.svelte";
  import { catalogColors, cossRadius, displayFont, mediumFont, textFont } from "./catalog/style";

  let { onclose }: { onclose: () => void } = $props();

  const playback = nativeModule("playback");
  let playbackState = $state.raw<NativeTypes.PlaybackState>();
  let problem = $state("");
  let scrubbing = $state(false);
  let scrubValue = $state(0);
  let showQueue = $state(false);

  const colors = $derived(catalogColors());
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
  const artSize = $derived(Math.min(320, Math.max(200, env.viewportWidth - 64)));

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

  function formatTime(seconds: number) {
    const whole = Math.max(0, Math.floor(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  }
</script>

<zstack maxwidth="infinity" maxheight="infinity" background={colors.page}>
  {#if current?.thumbnail}
    <asyncimage
      src={current.thumbnail}
      fit="fill"
      maxwidth="infinity"
      maxheight="infinity"
      blur={72}
      saturation={1.4}
      opacity={env.colorScheme === "dark" ? 0.38 : 0.22}
      clipped
      a11yhidden
    />
    <rectangle
      fill="ultraThinMaterial"
      maxwidth="infinity"
      maxheight="infinity"
      opacity={0.75}
      a11yhidden
    />
  {/if}

  <vstack spacing={0} maxwidth="infinity" maxheight="infinity">
    <hstack spacing={12} padding={{ horizontal: 20, top: 18, bottom: 8 }} maxwidth="infinity">
      <btn variant="plain" width={40} height={40} background={colors.muted}
        radius={cossRadius.lg} border={{ color: colors.border, width: 1 }}
        pressed={{ opacity: 0.72 }} onclick={onclose} a11ylabel="Close player">
        <sfsymbol name="chevron.down" size={16} weight="semibold" color={colors.caption} a11yhidden />
      </btn>
      <spacer />
      <txt fontname={mediumFont} size={14} color={colors.caption}>
        {showQueue ? "Up Next" : "Now Playing"}
      </txt>
      <spacer />
      <btn
        variant="plain"
        width={40}
        height={40}
        background={showQueue ? colors.primary : colors.muted}
        radius={cossRadius.lg}
        border={{ color: colors.border, width: 1 }}
        pressed={{ opacity: 0.72 }}
        onclick={() => (showQueue = !showQueue)}
        a11ylabel={showQueue ? "Show player" : "Show queue"}
      >
        <sfsymbol
          name={showQueue ? "music.note" : "list.bullet"}
          size={16}
          weight="semibold"
          color={showQueue ? colors.primaryForeground : colors.caption}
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
            >
              <hstack
                spacing={12}
                padding={{ horizontal: 12, vertical: 8 }}
                radius={cossRadius.xl}
                background={active ? colors.card : "clear"}
                border={active ? { color: colors.border, width: 1 } : undefined}
                pressed={{ opacity: 0.72 }}
                maxwidth="infinity"
                framealignment="leading"
              >
                <Cover src={track.thumbnail} size={46} radius={8} />
                <vstack alignment="leading" spacing={2} maxwidth="infinity" framealignment="leading">
                  <txt
                    fontname={mediumFont}
                    size={15}
                    weight={active ? "semibold" : "regular"}
                    lines={1}
                  >{track.title}</txt>
                  {#if track.artist}
                    <txt fontname={textFont} size={13} color={colors.caption} lines={1}>
                      {track.artist}
                    </txt>
                  {/if}
                </vstack>
                {#if active}
                  <sfsymbol
                    name={playing ? "waveform" : "pause.fill"}
                    size={16}
                    effect={playing ? "variableColor" : undefined}
                    a11yhidden
                  />
                {:else if track.duration > 0}
                  <txt size={12} design="monospaced" color={colors.caption}>
                    {formatTime(track.duration)}
                  </txt>
                {/if}
              </hstack>
            </btn>
          {:else}
            <txt color="secondary" padding={16}>The queue is empty.</txt>
          {/each}
        </vstack>
      </scrollview>
    {:else}
      <vstack
        alignment="center"
        spacing={20}
        padding={{ horizontal: 28, top: 8, bottom: 28 }}
        maxwidth="infinity"
        maxheight="infinity"
      >
        <spacer minlength={8} />

        <zstack
          scale={playing ? 1 : 0.92}
          animation={{ type: "spring", duration: 350, bounce: 0.25 }}
          shadow={{ color: "#00000040", radius: 24, y: 12 }}
        >
          <Cover src={current?.thumbnail} size={artSize} radius={18} />
        </zstack>

        <spacer minlength={8} />

        <vstack alignment="leading" spacing={4} maxwidth="infinity" framealignment="leading">
          <txt fontname={displayFont} size={22} lines={2}>
            {current?.title ?? "Nothing playing"}
          </txt>
          {#if current?.artist}
            <txt fontname={textFont} size={16} color={colors.caption} lines={1}>
              {current.artist}
            </txt>
          {/if}
        </vstack>

        {#if problem || playbackState?.error}
          <txt fontname={textFont} size={13} color="red" maxwidth="infinity" framealignment="leading">
            {problem || playbackState?.error}
          </txt>
        {/if}

        <vstack spacing={6} maxwidth="infinity">
          {#if current && duration > 0}
            <slider
              min={0}
              max={duration}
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
            <hstack maxwidth="infinity">
              <txt size={12} design="monospaced" color={colors.caption}>
                {formatTime(displayPosition)}
              </txt>
              <spacer />
              <txt size={12} design="monospaced" color={colors.caption}>
                -{formatTime(Math.max(0, duration - displayPosition))}
              </txt>
            </hstack>
          {:else if current}
            <progressview />
          {/if}
        </vstack>

        <hstack spacing={40} alignment="center" padding={{ vertical: 8 }}>
          <btn
            variant="plain"
            width={52}
            height={52}
            disabled={!canGoBack}
            onclick={() => run(() => playback.previous())}
            a11ylabel="Previous track"
          >
            <sfsymbol name="backward.fill" size={28} a11yhidden />
          </btn>

          <btn
            variant="plain"
            width={76}
            height={76}
            disabled={!playbackState?.tracks.length}
            onclick={() => run(() => playback.toggle())}
            a11ylabel={playing ? "Pause" : "Play"}
          >
            <sfsymbol
              name={playing ? "pause.circle.fill" : "play.circle.fill"}
              size={64}
              a11yhidden
            />
          </btn>

          <btn
            variant="plain"
            width={52}
            height={52}
            disabled={!canAdvance}
            onclick={() => run(() => playback.next())}
            a11ylabel="Next track"
          >
            <sfsymbol name="forward.fill" size={28} a11yhidden />
          </btn>
        </hstack>

        <spacer minlength={4} />

        {#if nextTrack}
          <btn variant="plain" onclick={() => (showQueue = true)} a11ylabel={`Up next: ${nextTrack.title}`}>
            <hstack spacing={6}>
              <sfsymbol name="text.line.first.and.arrowtriangle.forward" size={12} color={colors.caption} a11yhidden />
              <txt fontname={textFont} size={13} color={colors.caption} lines={1}>
                {playbackState?.prepared ? "Queued: " : "Up next: "}{nextTrack.title}
              </txt>
            </hstack>
          </btn>
        {/if}
      </vstack>
    {/if}
  </vstack>
</zstack>
