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
  let saving = $state(false);
  let error = $state("");

  async function toggle() {
    if (saving || liked.data === undefined) return;
    const next = !liked.data;
    const id = userId, key = ["likedTrack", id, track.id];
    saving = true;
    error = "";
    try {
      await setLiked(api, id, track, next);
      client.setQueryData(key, next);
      await client.invalidateQueries({ queryKey: ["likes", id] });
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Could not update your likes.";
    } finally {
      saving = false;
    }
  }
</script>

{#if liked.isError}
  <btn onclick={() => liked.refetch()}>Retry loading like</btn>
{:else}
  <btn variant="plain" width={44} height={44} disabled={saving || liked.data === undefined}
    a11ylabel={liked.data ? "Remove from Liked" : "Add to Liked"} onclick={toggle}>
    <sfsymbol name={liked.data ? "heart.fill" : "heart"} size={22} a11yhidden />
  </btn>
{/if}
{#if error}<txt font="footnote" color="red">{error}</txt>{/if}
