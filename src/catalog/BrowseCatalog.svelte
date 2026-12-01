<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { createQuery, createInfiniteQuery } from "@tanstack/svelte-query";
  import { getExplore, getFeedPage, type CatalogItem, type Track } from "../lib/catalog";
  import { player } from "../lib/player.svelte";
  import GenreShelf from "./GenreShelf.svelte";
  import MusicShelf from "./MusicShelf.svelte";
  import ScreenSpinner from "../ScreenSpinner.svelte";
  import { env } from "@sveltenative/swiftui/env";

  let { api, activeTab, onopen, onplay }: {
    activeTab: boolean;
    api: SupabaseClient | null; onopen: (item: CatalogItem) => void; onplay: (track: Track, queue: Track[]) => void;
  } = $props();
  const explore = createQuery(() => ({
    queryKey: ["explore"], enabled: activeTab, queryFn: ({ signal }) => getExplore(api, signal),
  }));
  const feed = createInfiniteQuery(() => ({
    queryKey: ["discoverFeed"], enabled: activeTab, initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => getFeedPage(api, pageParam, signal),
    getNextPageParam: (last) => last.nextPage ?? undefined,
  }));
</script>

{#if explore.isLoading && feed.isLoading}
<ScreenSpinner />
{:else}
<scrollview maxheight="infinity" indicators={false}>
<lazyvstack alignment="leading" spacing={28} padding={{ horizontal: env.viewportWidth >= 700 ? 32 : 20, top: 12, bottom: 40 }} maxwidth="infinity" framealignment="leading">
{#if explore.isPaused || feed.isPaused}<txt color="secondary">Reconnect to load the catalog.</txt>{/if}
{#each explore.data?.genres ?? [] as shelf (shelf.id)}
  <GenreShelf {shelf} {onopen} />
{/each}
{#each explore.data?.charts ?? [] as shelf (shelf.id)}
  <MusicShelf {shelf} {onopen} {onplay} currentId={player.current?.id} openingId={player.opening} playing={player.state?.playing} />
{/each}
{#if explore.isError || (explore.data && (!explore.data.genres || !explore.data.charts))}
  <btn disabled={explore.isFetching} onclick={() => explore.refetch()}>Retry genres and charts</btn>
{/if}
{#each feed.data?.pages ?? [] as page (page.page)}
  {#each page.sections as shelf (shelf.id)}
    <MusicShelf {shelf} {onopen} {onplay} currentId={player.current?.id} openingId={player.opening} playing={player.state?.playing} />
  {/each}
{/each}
{#if feed.isError}
  <txt color="red">{feed.error.message}</txt>
  <btn disabled={feed.isFetching} onclick={() => feed.isFetchNextPageError ? feed.fetchNextPage() : feed.refetch()}>Retry feed</btn>
{:else if feed.hasNextPage}
  <btn disabled={feed.isFetching} onclick={() => feed.fetchNextPage()}>Show more</btn>
{/if}
</lazyvstack>
</scrollview>
{/if}
