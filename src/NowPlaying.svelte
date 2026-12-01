<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { env } from "@sveltenative/swiftui/env";
  import { playback, player } from "./lib/player.svelte";
  import { canPlayTrack } from "./lib/catalog";
  import LikeButton from "./catalog/LikeButton.svelte";
  import Cover from "./catalog/Cover.svelte";
  import Lyrics from "./Lyrics.svelte";
  import { displayFont } from "./catalog/style";

  let { api, userId }: { api: SupabaseClient | null; userId?: string } = $props();
  let showQueue = $state(false);
  let showLyrics = $state(false);
  let scrubValue = $state<number>();
  const queue = $derived(player.state);
  const current = $derived(player.current);
  const index = $derived(queue?.index ?? -1);
  const next = $derived(queue?.tracks[index + 1]);
  const duration = $derived(queue?.duration ?? 0);
  const position = $derived(scrubValue ?? Math.min(duration, queue?.position ?? 0));
  const width = $derived(Math.min(460, Math.max(0, env.viewportWidth - 40)));
  const artwork = $derived(Math.min(width, env.viewportWidth * 0.81, Math.max(140, env.viewportHeight * 0.40)));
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
    <vstack spacing={0} maxwidth="infinity" padding={{ top: 10, bottom: 16 }}>
      <Cover src={current?.thumbnail} size={artwork} radius={16} bordered={false} dark symbol="opticaldisc" />
      <vstack spacing={0} {width} padding={{ top: Math.min(64, env.viewportHeight * 0.067) }}>
        <hstack spacing={8} maxwidth="infinity">
          <vstack alignment="leading" spacing={3} maxwidth="infinity" framealignment="leading">
            <txt font="title2" fontname={displayFont} color="white" lines={2} a11ytraits="header">
              {current?.title ?? "Nothing playing"}
            </txt>
            {#if current?.artist}<txt font="subheadline" color="#bab9b7" lines={2}>{current.artist}</txt>{/if}
          </vstack>
          {#if api && userId && current && !current.id.startsWith("demo-") && canPlayTrack(current)}
            {#key `${userId}:${current.id}`}<LikeButton {api} {userId} track={current} />{/key}
          {/if}
        </hstack>
        {#if player.error || queue?.error}<txt color="red" font="footnote">{player.error || queue?.error}</txt>{/if}
        {#if duration > 0 && current}
          <slider min={0} max={duration} value={position} controlsize="small" tint="white" maxwidth="infinity"
            a11ylabel="Playback position" oninput={(value) => (scrubValue = value)}
            onchange={(value) => { scrubValue = undefined; void player.command(() => playback.seek(value)); }} />
        {:else if current}
          <progressview />
        {:else}
          <vstack maxwidth="infinity" padding={{ vertical: 16 }} a11yhidden>
            <rectangle fill="#444443" height={2} maxwidth="infinity" />
          </vstack>
        {/if}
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
        <hstack spacing={0} maxwidth="infinity" padding={{ top: 8 }}>
          <txt font="caption" design="monospaced" color="#bab9b7" maxwidth="infinity" framealignment="leading">{time(position)}</txt>
          <airplaypicker width={44} height={44} a11ylabel="Choose audio output" />
          <txt font="caption" design="monospaced" color="#bab9b7" maxwidth="infinity" framealignment="trailing">−{time(duration - position)}</txt>
        </hstack>
        {#if current?.artist && !current.id.startsWith("demo-")}
          <btn variant="plain" minheight={44} onclick={() => showLyrics = !showLyrics}>{showLyrics ? "Hide lyrics" : "Show lyrics"}</btn>
          {#if showLyrics}{#key current.id}<Lyrics />{/key}{/if}
        {/if}
      </vstack>
    </vstack>
  {/if}
</scrollview>
