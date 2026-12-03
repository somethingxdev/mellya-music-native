<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { env } from "@sveltenative/swiftui/env";
  import { playback, player } from "./lib/player.svelte";
  import { albumCover, canPlayTrack, findAlbumCover } from "./lib/catalog";
  import { createQuery } from "@tanstack/svelte-query";
  import { queryClient } from "./lib/queries";
  import LikeButton from "./catalog/LikeButton.svelte";
  import Cover from "./catalog/Cover.svelte";
  import Lyrics from "./Lyrics.svelte";
  import { displayFont, playerSurface } from "./catalog/style";

  let { api, userId }: { api: SupabaseClient | null; userId?: string } = $props();
  let showQueue = $state(false);
  let showLyrics = $state(false);
  let scrubValue = $state<number>();
  const queue = $derived(player.state);
  const current = $derived(player.current);
  const originalCover = $derived(albumCover(current?.thumbnail));
  const replacement = createQuery(() => {
    const track = current;
    return {
      queryKey: ["albumCover", userId, track?.id, track?.artist, track?.title],
      enabled: !!track?.artist && !originalCover && !track.id.startsWith("demo-"),
      queryFn: ({ signal }) => findAlbumCover(api, track!, signal),
    };
  }, () => queryClient);
  const cover = $derived(originalCover ?? replacement.data);
  const index = $derived(queue?.index ?? -1);
  const next = $derived(queue?.tracks[index + 1]);
  const duration = $derived(queue?.duration ?? 0);
  const position = $derived(scrubValue ?? Math.min(duration, queue?.position ?? 0));
  const width = $derived(Math.min(460, Math.max(0, env.viewportWidth - 40)));
  const usableHeight = $derived(Math.max(0, env.viewportHeight - env.safeAreaInsets.top - env.safeAreaInsets.bottom - 44));
  const artwork = $derived(Math.min(width, Math.max(160, usableHeight * 48 / 100)));
  function time(seconds: number) {
    const whole = Math.max(0, Math.floor(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  }
</script>

{#snippet control(label: string, symbol: string, size: number, action: () => void, disabled = false)}
  <btn variant="plain" width={size > 40 ? 68 : 44} height={size > 40 ? 68 : 44}
    {disabled} onclick={action} a11ylabel={label} pressed={{ opacity: 0.65 }}>
    <sfsymbol name={symbol} {size} color="white" a11yhidden />
  </btn>
{/snippet}

<scrollview indicators={false} maxheight="infinity" maxwidth="infinity" testid="expanded-player">
  <background>
    <zstack maxwidth="infinity" maxheight="infinity" clipped hittestable={false} a11yhidden>
      <zstack maxwidth="infinity" maxheight="infinity" scale={1.18}
        phases={queue?.playing && !env.reduceMotion ? [
            { x: -12, rotation: -3, animation: { type: "easeInOut", duration: 7200 } },
            { x: 12, rotation: 3, animation: { type: "easeInOut", duration: 7200 } },
          ] : undefined}>
        <rectangle fill={{ linear: ["#34464b", "#302d42", playerSurface], start: "topLeading", end: "bottomTrailing" }} />
        {#if cover}
          <cachedcover src={cover} maxwidth="infinity" maxheight="infinity" blur={48} opacity={0.42} />
        {/if}
      </zstack>
      <rectangle fill={{ linear: ["#00000022", "#000000aa"], start: "top", end: "bottom" }} />
    </zstack>
  </background>
  {#if showQueue}
    <lazyvstack alignment="leading" spacing={8} padding={{ horizontal: 20, bottom: 20 }} maxwidth="infinity">
      <hstack maxwidth="infinity">
        <txt font="title2" fontname={displayFont} color="white" a11ytraits="header">Up Next</txt>
        <spacer />
        {@render control("Show player", "xmark", 16, () => { showQueue = false; })}
      </hstack>
      {#each queue?.tracks ?? [] as track, i (`${i}:${track.id}`)}
        <btn variant="plain" a11ylabel={`Play ${track.title}`} a11ytraits={i === index ? "selected" : undefined}
          onclick={() => { void player.command(() => playback.play(i)); showQueue = false; }}>
          <hstack spacing={12} minheight={52} maxwidth="infinity">
            <Cover src={track.thumbnail} size={44} radius={8} bordered={false} dark />
            <vstack alignment="leading" spacing={2} maxwidth="infinity" framealignment="leading">
              <txt font="subheadline" color="white" weight="semibold" lines={2}>{track.title}</txt>
              {#if track.artist}<txt font="caption" color="#bab9b7" lines={1}>{track.artist}</txt>{/if}
            </vstack>
            {#if i === index}
              <sfsymbol name={queue?.playing ? "waveform" : "pause.fill"} size={16} color="white" a11yhidden />
            {:else if track.duration > 0}
              <txt font="caption" color="#bab9b7">{time(track.duration)}</txt>
            {/if}
          </hstack>
        </btn>
      {:else}
        <txt color="#bab9b7">The queue is empty.</txt>
      {/each}
      <btn disabled={!queue?.tracks.length && !player.opening} onclick={() => player.command(() => playback.clear())}>Clear queue</btn>
      <btn onclick={() => player.command(() => playback.reset())}>Load demo tones</btn>
    </lazyvstack>
  {:else}
    <vstack spacing={0} maxwidth="infinity" minheight={usableHeight} padding={{ top: 8, bottom: 12 }}>
      <spacer minheight={8} />
      <Cover src={cover} size={artwork} radius={16} bordered={false} dark symbol="opticaldisc" />
      <spacer minheight={16} />
      <vstack spacing={0} {width}>
        <hstack spacing={8} maxwidth="infinity" padding={{ bottom: 14 }}>
          <vstack alignment="leading" spacing={7} maxwidth="infinity" framealignment="leading">
            <txt font="title2" fontname={displayFont} color="white" lines={2} a11ytraits="header">
              {current?.title ?? ""}
            </txt>
            {#if current?.artist}<txt font="subheadline" color="#bab9b7" lines={2}>{current.artist}</txt>{/if}
          </vstack>
          {#if api && userId && current && !current.id.startsWith("demo-") && canPlayTrack(current)}
            {#key `${userId}:${current.id}`}<LikeButton {api} {userId} track={current} />{/key}
          {/if}
        </hstack>
        {#if player.error || queue?.error}<txt color="red" font="footnote">{player.error || queue?.error}</txt>{/if}
        {#if duration > 0 && current}
          {@const filled = Math.max(0, width - 10) * Math.max(0, Math.min(1, position / duration))}
          <zstack alignment="leading" height={44} {width}>
            <zstack alignment="leading" {width} height={3} radius={1.5} background="#ffffff47" a11yhidden>
              <rectangle fill="white" width={filled + 5} height={3} radius={1.5} />
            </zstack>
            <rectangle fill="white" width={10} height={10} radius={5} offset={{ x: filled, y: 0 }} a11yhidden />
            <slider min={0} max={duration} value={position} height={44} opacity={0.02} maxwidth="infinity"
              a11ylabel="Playback position" a11yvalue={`${time(position)} / ${time(duration)}`} oninput={(value) => (scrubValue = value)}
              onchange={(value) => { scrubValue = undefined; void player.command(() => playback.seek(value)); }} />
          </zstack>
        {:else if current}
          <zstack alignment="leading" height={44} {width} a11ylabel="Loading track">
            <zstack alignment="leading" {width} height={3} radius={1.5} background="#ffffff33" clipped a11yhidden>
              <rectangle fill="#ffffffcc" width={Math.round(width * 0.32)} height={3} radius={1.5}
                phases={!env.reduceMotion ? [
                  { x: 0, animation: { type: "easeInOut", duration: 900 } },
                  { x: Math.round(width * 0.68), animation: { type: "easeInOut", duration: 900 } },
                ] : undefined} />
            </zstack>
          </zstack>
        {:else}
          <zstack alignment="leading" height={44} {width} a11yhidden>
            <rectangle fill="#444443" {width} height={3} radius={1.5} />
          </zstack>
        {/if}
        <hstack spacing={0} maxwidth="infinity" padding={{ bottom: 10 }}>
          <txt font="caption" design="monospaced" color="#bab9b7">{time(position)}</txt>
          <spacer />
          <txt font="caption" design="monospaced" color="#bab9b7">{duration > 0 ? `−${time(duration - position)}` : "−−:−−"}</txt>
        </hstack>
        <hstack spacing={0} maxwidth="infinity" padding={{ vertical: 8 }}>
          {@render control("Show queue", "list.bullet", 18, () => { showQueue = true; })}
          <spacer />
          {@render control("Previous track", "backward.end.fill", 22, () => player.command(() => playback.previous()), index < 0)}
          <spacer />
          {@render control(queue?.playing ? "Pause" : "Play", queue?.playing ? "pause.circle.fill" : "play.circle.fill",
            62, () => player.command(() => playback.toggle()), !queue?.tracks.length)}
          <spacer />
          {@render control("Next track", "forward.end.fill", 22, () => player.command(() => playback.next()), !next)}
          <spacer />
          <btn variant="plain" width={44} height={44} onclick={() => player.command(() => playback.toggleRepeat())}
            a11ylabel={queue?.repeatQueue ? "Turn repeat queue off" : "Repeat queue"} a11ytraits={queue?.repeatQueue ? "selected" : undefined}>
            <sfsymbol name={queue?.repeatQueue ? "repeat.circle.fill" : "repeat"} size={20} color="white" a11yhidden />
          </btn>
        </hstack>
        <hstack spacing={24} maxwidth="infinity" padding={{ top: 10 }}>
          <spacer />
          {#if current?.artist && !current.id.startsWith("demo-")}
            {@render control("Lyrics", "text.quote", 19, () => { showLyrics = true; })}
          {/if}
          <airplaypicker width={44} height={44} a11ylabel="Choose audio output" />
          <spacer />
        </hstack>
      </vstack>
    </vstack>
  {/if}
</scrollview>
{#if showLyrics && current?.artist && !current.id.startsWith("demo-")}
  <fullscreencover presentationbackground={playerSurface} colorscheme="dark" tint="white"
    onpresentedchange={(open) => showLyrics = open}>
    {#key current.id}<Lyrics onclose={() => showLyrics = false} />{/key}
  </fullscreencover>
{/if}
