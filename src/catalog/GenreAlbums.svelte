<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { createQuery } from "@tanstack/svelte-query";
  import type { CatalogItem } from "../lib/catalog";
  import { catalogPageQuery } from "../lib/queries";
  import MusicShelf from "./MusicShelf.svelte";

  let { api, genre, onopen }: { api: SupabaseClient | null; genre: CatalogItem; onopen: (item: CatalogItem) => void } = $props();
  let visible = $state(false);
  const category = createQuery(() => ({ ...catalogPageQuery(api, genre), enabled: visible }));
  const albums = $derived([...new Map(
    (category.data?.sections ?? []).flatMap(({ items }) => items)
      .filter((item) => item.kind === "album")
      .map((item) => [item.id, item]),
  ).values()]);
</script>

<vstack minheight={1} onappear={() => (visible = true)}>
  {#if albums.length}
    <vstack padding={{ bottom: 48 }}>
      <MusicShelf shelf={{ id: genre.id, title: `${genre.title} albums`, tracks: [], items: albums }} {onopen} />
    </vstack>
  {/if}
</vstack>
