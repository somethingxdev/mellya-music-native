<script lang="ts">
  import { nativeModule } from "@sveltenative/swiftui/native";
  import { createQuery } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import { player } from "./lib/player.svelte";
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

<vstack alignment="leading" spacing={12} padding={16} maxwidth="infinity" background="#282827" radius={16}>
  <txt font="caption" weight="semibold" color="#bab9b7">Lyrics · LRCLIB</txt>
  {#if result.isPaused}<txt color="white">Reconnect to load lyrics.</txt>
  {:else if result.isPending}<progressview a11ylabel="Loading lyrics" />
  {:else if result.isError}
    <txt color="white">Couldn’t load the lyrics.</txt>
    <btn onclick={() => result.refetch()}>Try again</btn>
  {:else if result.data?.instrumental}<txt color="white">Instrumental</txt>
  {:else if lines.length}
    <txt font="title2" weight="semibold" color="white">{lines[index]?.text || "♪"}</txt>
    {#if lines[index + 1]?.text}<txt color="#bab9b7">{lines[index + 1].text}</txt>{/if}
  {:else}<txt color="white">{result.data?.plain || "No lyrics found for this recording."}</txt>{/if}
</vstack>
