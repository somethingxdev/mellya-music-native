<script lang="ts">
  import { createQuery, useQueryClient } from "@tanstack/svelte-query";
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { isLiked, setLiked } from "../lib/library";
  import type { Track } from "../lib/catalog";

  let { api, userId, track }: { api: SupabaseClient; userId: string; track: Track } = $props();
  const client = useQueryClient();
  const liked = createQuery(() => ({
    queryKey: ["likedTrack", userId, track.id],
    queryFn: ({ signal }) => isLiked(api, userId, track.id, signal),
  }));
  let pending = $state<boolean>();
  const selected = $derived(pending ?? liked.data);
  let taps = $state(0);
  let error = $state("");

  async function toggle() {
    if (pending !== undefined || liked.data === undefined) return;
    const next = !liked.data;
    const id = userId, key = ["likedTrack", id, track.id];
    pending = next;
    taps++;
    error = "";
    try {
      await setLiked(api, id, track, next);
      client.setQueryData(key, next);
      void client.invalidateQueries({ queryKey: ["likes", id] });
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Could not update your likes.";
    } finally {
      pending = undefined;
    }
  }
</script>

{#if liked.isError}
  <btn onclick={() => liked.refetch()}>Retry loading like</btn>
{:else}
  <btn variant="plain" width={44} height={44} disabled={liked.data === undefined}
    sensoryfeedback={{ weight: "light", intensity: 0.6 }} feedbacktrigger={taps}
    a11ylabel={selected ? "Remove from Liked" : "Add to Liked"} onclick={toggle}>
    <sfsymbol name={selected ? "checkmark.circle.fill" : "plus.circle"} size={23} color="white" effect="bounce" trigger={taps} a11yhidden />
  </btn>
{/if}
{#if error}<txt font="footnote" color="red">{error}</txt>{/if}
