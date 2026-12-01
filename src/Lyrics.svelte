<script lang="ts">
  import { nativeModule } from "@sveltenative/swiftui/native";
  import { createQuery } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import { player } from "./lib/player.svelte";
  import ScreenSpinner from "./ScreenSpinner.svelte";
  let { onclose }: { onclose: () => void } = $props();
  const lyrics = nativeModule("lyrics");
  // The parent keys this panel by recording. Sample the duration once: progress
  // notifications can revise it and must not trigger new network requests.
  const recording = untrack(() => player.current!);
  const duration = untrack(() => Math.round(player.state?.duration || recording.duration || 0));
  const result = createQuery(() => ({
    queryKey: ["lyrics", recording.id, recording.artist, recording.title, duration],
    queryFn: ({ signal }) => lyrics.lookup(recording.artist!, recording.title, duration, signal),
  }));
  const lines = $derived(result.data?.lines ?? []);
  const position = $derived(player.state?.position ?? 0);
  const index = $derived.by(() => {
    const next = lines.findIndex(line => line.time > position);
    return (next < 0 ? lines.length : next) - 1;
  });
</script>

<vstack spacing={0} maxwidth="infinity" maxheight="infinity" framealignment="topLeading">
  <hstack spacing={12} padding={{ horizontal: 20, vertical: 8 }} maxwidth="infinity">
    <vstack alignment="leading" spacing={2} maxwidth="infinity" framealignment="leading">
      <txt font="headline" color="white" lines={2} a11ytraits="header">{recording.title}</txt>
      <txt font="subheadline" color="#bab9b7" lines={1}>{recording.artist}</txt>
    </vstack>
    <btn variant="plain" width={44} height={44} a11ylabel="Back to player" onclick={onclose}>
      <sfsymbol name="xmark" size={18} color="white" a11yhidden />
    </btn>
  </hstack>
  {#if result.isLoading}<ScreenSpinner label="Loading lyrics" />{:else}
  <scrollview maxheight="infinity" maxwidth="infinity" scrollid={index >= 0 ? index : null}>
  <lazyvstack alignment="leading" spacing={16} padding={{ horizontal: 20, vertical: 16 }}
    maxwidth="infinity" framealignment="leading">
  {#if result.isPaused}<txt color="white">Reconnect to load lyrics.</txt>
  {:else if result.isError}
    <txt color="white">Couldn’t load the lyrics.</txt>
    <btn onclick={() => result.refetch()}>Try again</btn>
  {:else if result.data?.instrumental}<txt color="white">Instrumental</txt>
  {:else if lines.length}
    {#each lines as line, i (i)}
      <txt tag={i} font="title2" weight="semibold" color={i === index ? "white" : "#bab9b7"}
        maxwidth="infinity" framealignment="leading">{line.text || "♪"}</txt>
    {/each}
  {:else}<txt color="white">{result.data?.plain || "No lyrics found for this recording."}</txt>{/if}
    <txt font="caption" color="#bab9b7">Lyrics · LRCLIB</txt>
  </lazyvstack>
  </scrollview>
  {/if}
</vstack>
