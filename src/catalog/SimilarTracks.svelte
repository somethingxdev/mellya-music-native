<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { canPlayTrack, type CatalogItem, type Track } from "../lib/catalog";
  import { catalogPageQuery } from "../lib/queries";
  import { similar } from "../lib/taste";
  import { player } from "../lib/player.svelte";
  import picks from "./artist-picks.json";
  import MusicShelf from "./MusicShelf.svelte";

  let { api, seed, onplay }: { api: SupabaseClient | null; seed: CatalogItem; onplay: (track: Track, queue: Track[]) => void } = $props();
  const client = useQueryClient();
  const page = (a: CatalogItem) => client.fetchQuery(catalogPageQuery(api, a));
  const recommendations = createQuery(() => {
    const artist = seed;
    return {
      queryKey: ["similarTracks", artist.id],
      queryFn: async () => {
        const source = await page(artist).catch(error => {
          if (!similar(artist, [], []).length) throw error;
          return undefined;
        });
        const neighbors = similar(artist, source?.sections.flatMap(s => s.items) ?? [], []).slice(0, 3);
        const results = await Promise.allSettled(neighbors.map(async a => picks.find(p => p.artist.id === a.id)?.tracks ??
          (await page(a)).sections.flatMap(s => s.tracks)));
        const rows = results.flatMap(r => r.status === "fulfilled" ? r.value.filter(canPlayTrack).slice(0, 3) : []);
        if (!rows.length && results.some(r => r.status === "rejected")) throw new Error("Could not load suggestions.");
        return [...new Map(rows.map(t => [t.id, t])).values()];
      },
    };
  });
</script>

{#if recommendations.data?.length}
  {@const tracks = recommendations.data}
  <vstack alignment="leading" spacing={8}>
    <MusicShelf shelf={{ id: seed.id, title: `More like ${seed.title}`, items: [], tracks }} onopen={() => {}} {onplay}
      currentId={player.current?.id} openingId={player.opening} playing={player.state?.playing} />
    <btn onclick={() => onplay(tracks[0], tracks)}>Play all</btn>
  </vstack>
{:else if recommendations.isError}
  <btn onclick={() => recommendations.refetch()}>Retry suggestions for {seed.title}</btn>
{/if}
