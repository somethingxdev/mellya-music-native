<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { createQuery } from "@tanstack/svelte-query";
  import { env } from "@sveltenative/swiftui/env";
  import { searchArtist, searchTracks, type CatalogItem, type Track } from "./lib/catalog";
  import { player } from "./lib/player.svelte";
  import Cover from "./catalog/Cover.svelte";
  import MusicShelf from "./catalog/MusicShelf.svelte";
  import { catalogColors, displayFont } from "./catalog/style";

  let { api, onopen, onplay, onclose }: {
    api: SupabaseClient | null; onopen: (item: CatalogItem) => void; onplay: (track: Track, queue: Track[]) => void;
    onclose: () => void;
  } = $props();
  const colors = $derived(catalogColors());
  let input = $state("");
  let query = $state("");
  const tracks = createQuery(() => ({
    queryKey: ["searchTracks", query], enabled: !!query,
    queryFn: ({ signal }) => searchTracks(api, query, signal),
  }));
  const artist = createQuery(() => ({
    queryKey: ["searchArtist", query], enabled: !!query,
    queryFn: ({ signal }) => searchArtist(api, query, signal).then(result => result ?? null),
  }));
  function submit() {
    const text = input.trim();
    if (text.length <= 150) query = text;
  }
</script>

<navstack>
  <screen title="Search" navbarbackground={colors.page}>
    <toolbar placement="trailing"><btn onclick={onclose}>Done</btn></toolbar>
    <searchable bind:value={input} prompt="Song or artist" placement="navigationBarDrawer" drawer="always" onsubmit={submit} />
    <vstack spacing={0} background={colors.page} maxheight="infinity">
      <scrollview maxheight="infinity" indicators={false}>
        <lazyvstack alignment="leading" spacing={16}
          padding={{ horizontal: env.viewportWidth >= 700 ? 32 : 20, top: 16, bottom: 32 }}
          maxwidth="infinity" framealignment="leading">
          {#if input.trim().length > 150}
            <txt color="secondary">Use 150 characters or fewer.</txt>
          {:else if !query}
            <txt color="secondary">Search for songs or artists in the catalog.</txt>
          {:else}
            {#if artist.data}
              {@const match = artist.data}
              <btn variant="plain" onclick={() => onopen(match)} a11ylabel={`Open artist ${match.title}`}>
                <hstack spacing={14} padding={12} radius={12} background={colors.card} maxwidth="infinity">
                  <Cover src={match.thumbnail} size={64} radius={32} symbol="person.fill" />
                  <vstack alignment="leading" spacing={4} maxwidth="infinity" framealignment="leading">
                    <txt font="title2" fontname={displayFont} lines={2}>{match.title}</txt>
                    <txt font="footnote" color={colors.caption}>{match.subtitle || "Artist"}</txt>
                  </vstack>
                  <sfsymbol name="chevron.right" size={14} color={colors.caption} a11yhidden />
                </hstack>
              </btn>
            {:else if artist.isError}
              <btn onclick={() => artist.refetch()}>Retry artist search</btn>
            {/if}
            {#if tracks.isPaused}
              <txt color="secondary">Reconnect to search.</txt>
            {:else if tracks.isPending}
              <progressview>Searching for {query}…</progressview>
            {:else if tracks.isError}
              <txt color="red">{tracks.error.message}</txt>
              <btn onclick={() => tracks.refetch()}>Retry track search</btn>
            {:else if tracks.data.length}
              <MusicShelf shelf={{ id: "search", title: "", tracks: tracks.data, items: [] }}
                {onopen} {onplay} currentId={player.current?.id} openingId={player.opening}
                playing={player.state?.playing} limit={Infinity} />
            {:else}
              <txt color="secondary">No tracks found for “{query}”.</txt>
            {/if}
          {/if}
        </lazyvstack>
      </scrollview>
    </vstack>
  </screen>
</navstack>
