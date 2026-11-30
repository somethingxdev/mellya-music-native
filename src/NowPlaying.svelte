<script lang="ts">
  import { onMount } from "svelte";
  import { env } from "swiftui-svelte/env";
  import { nativeModule, type NativeTypes } from "swiftui-svelte/native";
  import Cover from "./catalog/Cover.svelte";
  import { displayFont, mediumFont, textFont } from "./catalog/style";

  let { onclose }: { onclose: () => void } = $props();

  const playback = nativeModule("playback");
  let playbackState = $state.raw<NativeTypes.PlaybackState>();
  let problem = $state("");
  let scrubbing = $state(false);
  let scrubValue = $state(0);
  let showQueue = $state(false);

  const sheet = {
    page: "#080808",
    foreground: "#f5f5f5",
    caption: "#ffffffa6",
  } as const;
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
  const artSize = $derived(Math.min(
    320,
    Math.max(160, env.viewportWidth - 64),
    Math.max(160, env.viewportHeight - 480),
  ));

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

<zstack colorscheme="dark" maxwidth="infinity" maxheight="infinity" background={sheet.page} tint={sheet.foreground} clipped>
  {#if current?.thumbnail}
    <asyncimage
      src={current.thumbnail}
      fit="fill"
      maxwidth="infinity"
      maxheight="infinity"
      scale={1.32}
      blur={92}
      saturation={1.2}
      opacity={0.48}
      phases={[
        { scale: 1.32, x: -18, y: -12, rotation: -6, opacity: 0.46, animation: { type: "easeInOut", duration: 8500 } },
        { scale: 1.46, x: 20, y: 14, rotation: 8, opacity: 0.54, animation: { type: "easeInOut", duration: 8500 } },
        { scale: 1.36, x: -8, y: 18, rotation: -3, opacity: 0.44, animation: { type: "easeInOut", duration: 8500 } },
      ]}
      clipped
      a11yhidden
    />
    <asyncimage
      src={current.thumbnail}
      fit="fill"
      maxwidth="infinity"
      maxheight="infinity"
      scale={1.42}
      rotation={170}
      blur={104}
      saturation={1.25}
      opacity={0.28}
      blendmode="screen"
      phases={[
        { scale: 1.48, x: 24, y: 16, rotation: 162, opacity: 0.24, animation: { type: "easeInOut", duration: 10500 } },
        { scale: 1.34, x: -22, y: -16, rotation: 194, opacity: 0.34, animation: { type: "easeInOut", duration: 10500 } },
        { scale: 1.44, x: 14, y: -18, rotation: 176, opacity: 0.26, animation: { type: "easeInOut", duration: 10500 } },
      ]}
      clipped
      a11yhidden
    />
    <rectangle
      fill={{
        linear: [
          { color: "#08080838", location: 0 },
          { color: "#0808088a", location: 0.54 },
          { color: "#080808eb", location: 1 },
        ],
        start: "top",
        end: "bottom",
      }}
      maxwidth="infinity"
      maxheight="infinity"
      a11yhidden
    />
  {/if}

  <vstack spacing={0} maxwidth="infinity" maxheight="infinity">
    <hstack spacing={12} padding={{ horizontal: 20, top: 18, bottom: 8 }} maxwidth="infinity">
      <btn variant="plain" width={44} height={44}
        pressed={{ opacity: 0.72 }} onclick={onclose} a11ylabel="Close player">
        <sfsymbol name="chevron.down" size={18} weight="semibold" color={sheet.foreground} a11yhidden />
      </btn>
      <spacer />
      <txt fontname={mediumFont} size={14} color={sheet.caption}>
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
          color={sheet.foreground}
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
                <Cover src={track.thumbnail} size={46} radius={8} />
                <vstack alignment="leading" spacing={2} maxwidth="infinity" framealignment="leading">
                  <txt
                    fontname={mediumFont}
                    size={15}
                    weight={active ? "semibold" : "regular"}
                    color={sheet.foreground}
                    lines={1}
                  >{track.title}</txt>
                  {#if track.artist}
                    <txt fontname={textFont} size={13} color={sheet.caption} lines={1}>
                      {track.artist}
                    </txt>
                  {/if}
                </vstack>
                {#if active}
                  <sfsymbol
                    name={playing ? "waveform" : "pause.fill"}
                    size={16}
                    color={sheet.foreground}
                    effect={playing ? "variableColor" : undefined}
                    a11yhidden
                  />
                {:else if track.duration > 0}
                  <txt size={12} design="monospaced" color={sheet.caption}>
                    {formatTime(track.duration)}
                  </txt>
                {/if}
              </hstack>
            </btn>
          {:else}
            <txt color={sheet.caption} padding={16}>The queue is empty.</txt>
          {/each}
        </vstack>
      </scrollview>
    {:else}
      <scrollview maxheight="infinity" indicators={false}>
        <vstack
          alignment="center"
          spacing={20}
          padding={{ horizontal: 28, top: 16, bottom: 28 }}
          maxwidth="infinity"
        >
          <zstack
            scale={playing ? 1 : 0.92}
            animation={{ type: "spring", duration: 350, bounce: 0.25 }}
            shadow={{ color: "#00000066", radius: 28, y: 14 }}
          >
            <Cover src={current?.thumbnail} size={artSize} radius={18} />
          </zstack>

          <vstack alignment="leading" spacing={4} maxwidth="infinity" framealignment="leading">
            <txt fontname={displayFont} size={22} color={sheet.foreground} lines={1}>
              {current?.title ?? "Nothing playing"}
            </txt>
            {#if current?.artist}
              <txt fontname={textFont} size={16} color={sheet.caption} lines={1}>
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
                <txt size={12} design="monospaced" color={sheet.caption}>
                  {formatTime(displayPosition)}
                </txt>
                <spacer />
                <txt size={12} design="monospaced" color={sheet.caption}>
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
              pressed={{ scale: 0.88, opacity: 0.72 }}
              onclick={() => run(() => playback.previous())}
              a11ylabel="Previous track"
            >
              <sfsymbol name="backward.fill" size={28} color={sheet.foreground} a11yhidden />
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
                name={playing ? "pause.fill" : "play.fill"}
                size={48}
                color={sheet.foreground}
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
              <sfsymbol name="forward.fill" size={28} color={sheet.foreground} a11yhidden />
            </btn>
          </hstack>

          {#if nextTrack}
            <btn variant="plain" pressed={{ opacity: 0.72 }} onclick={() => (showQueue = true)} a11ylabel={`Up next: ${nextTrack.title}`}>
              <hstack spacing={6}>
                <sfsymbol name="text.line.first.and.arrowtriangle.forward" size={12} color={sheet.caption} a11yhidden />
                <txt fontname={textFont} size={13} color={sheet.caption} lines={1}>
                  {playbackState?.prepared ? "Queued: " : "Up next: "}{nextTrack.title}
                </txt>
              </hstack>
            </btn>
          {/if}
        </vstack>
      </scrollview>
    {/if}
  </vstack>
</zstack>
