<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { createInfiniteQuery, createQuery } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { env } from "swiftui-svelte/env";
  import { playback, player } from "./lib/player.svelte";
  import {
    getExplore,
    getFeedPage,
    searchTracks,
    type CatalogItem,
    type Shelf,
    type Track,
  } from "./lib/catalog";
  import Cover from "./catalog/Cover.svelte";
  import Detail from "./catalog/Detail.svelte";
  import GenreAlbums from "./catalog/GenreAlbums.svelte";
  import GenreShelf from "./catalog/GenreShelf.svelte";
  import MusicShelf from "./catalog/MusicShelf.svelte";
  import { catalogColors, displayFont } from "./catalog/style";

  let { api, onplayer }: { api: SupabaseClient | null; onplayer: () => void } = $props();
  const explore = createQuery(() => ({
    queryKey: ["explore"],
    queryFn: ({ signal }) => getExplore(api, signal),
    staleTime: (query) => query.state.data?.charts && query.state.data?.genres ? 15 * 60_000 : 0,
  }));
  const feed = createInfiniteQuery(() => ({
    queryKey: ["discoverFeed"],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => getFeedPage(api, pageParam, signal),
    getNextPageParam: (page) => page.nextPage ?? undefined,
  }));

  let genreCount = $state(6);
  const genres = $derived(
    (
      explore.data?.genres?.find((shelf) => shelf.title === "Genres") ??
      explore.data?.genres?.find((shelf) => shelf.items.some((item) => item.kind === "category"))
    )?.items ?? [],
  );
  const firstGenreShelf = $derived(explore.data?.genres?.[0]);
  const releaseShelf = $derived(explore.data?.charts?.find(
    (shelf) => shelf.items.some((item) => item.kind === "album"),
  ));
  const colors = $derived(catalogColors());
  const gutter = $derived(env.viewportWidth >= 700 ? 32 : 20);
  let path = $state.raw<CatalogItem[]>([]);

  let searchOpen = $state(false);
  let searchQuery = $state("");
  let searchedFor = $state("");
  let searching = $state(false);
  let searchError = $state("");
  let searchResults = $state.raw<Track[]>([]);
  let searchRequest: AbortController | undefined;

  const playbackState = $derived(player.state);
  const current = $derived(player.current);
  const remoteTrack = $derived(current?.id.startsWith("demo-") ? undefined : current);
  const playing = $derived(playbackState?.playing ?? false);
  const canAdvance = $derived(
    !!playbackState && (playbackState.index ?? -1) + 1 < playbackState.tracks.length,
  );
  const openingId = $derived(player.opening);
  const playError = $derived(player.error);
  let openTimer: ReturnType<typeof setTimeout> | undefined;

  onMount(() => {
    return () => {
      searchRequest?.abort();
      if (openTimer) clearTimeout(openTimer);
    };
  });

  function message(error: unknown) {
    return error instanceof Error ? error.message : "Could not start playback.";
  }

  function open(item: CatalogItem) {
    searchOpen = false;
    path = [...path, item];
  }

  function openPlayer() {
    if (openTimer) clearTimeout(openTimer);
    if (searchOpen) {
      searchOpen = false;
      openTimer = setTimeout(() => {
        openTimer = undefined;
        onplayer();
      }, 280);
    } else {
      onplayer();
    }
  }

  async function refreshExplore() {
    await Promise.all([explore.refetch(), feed.refetch()]);
  }

  async function runSearch() {
    const input = searchQuery.trim();
    if (!input || input.length > 150) return;
    if (searching && input === searchedFor) return;
    searchRequest?.abort();
    const controller = new AbortController();
    searchRequest = controller;
    searchedFor = input;
    searching = true;
    searchError = "";
    searchResults = [];
    try {
      const tracks = await searchTracks(api, input, controller.signal);
      if (!controller.signal.aborted) searchResults = tracks;
    } catch (error) {
      if (!controller.signal.aborted) searchError = message(error);
    } finally {
      if (searchRequest === controller) searching = false;
    }
  }

  async function play(track: Track, queue?: Track[], openSheet = true) {
    if (current?.id === track.id && !playbackState?.error) {
      player.cancel();
      if (!playing || !openSheet) await player.command(() => playback.toggle());
      if (openSheet && !player.error) openPlayer();
    } else if (await player.select(api, track, queue)) {
      if (openSheet) openPlayer();
    }
  }
</script>

{#snippet shelfView(shelf: Shelf, limit?: number)}
  <MusicShelf {shelf} onopen={open} onplay={play} currentId={current?.id} {openingId} {playing} {limit} />
{/snippet}

{#snippet playbackBar(track: Track)}
  <hstack spacing={0} background={colors.card} maxwidth="infinity">
    <btn variant="plain" onclick={openPlayer}
      a11ylabel={`Open player, ${track.title}${track.artist ? `, ${track.artist}` : ""}`} maxwidth="infinity">
      <hstack spacing={12} maxwidth="infinity" minheight={56} padding={{ trailing: 4 }}>
        <Cover src={track.thumbnail} size={56} radius={0} />
        <vstack alignment="leading" spacing={2} maxwidth="infinity" framealignment="leading">
          <txt font="subheadline" weight="semibold" lines={1}>{track.title}</txt>
          {#if track.artist}
            <txt font="caption" color={colors.caption} lines={1}>{track.artist}</txt>
          {/if}
        </vstack>
      </hstack>
    </btn>
    <btn variant="plain" width={44} height={44} onclick={() => play(track, undefined, false)}
      a11ylabel={playing ? "Pause" : "Play"}>
      <sfsymbol name={playing ? "pause.fill" : "play.fill"} size={20} color={colors.foreground} a11yhidden />
    </btn>
    <btn variant="plain" width={44} height={44} disabled={!canAdvance} onclick={() => player.command(() => playback.next())} a11ylabel="Next track">
      <sfsymbol name="forward.end.fill" size={20} color={colors.foreground} a11yhidden />
    </btn>
  </hstack>
{/snippet}

{#snippet playbackControls()}
  {#if remoteTrack || playError || playbackState?.error}
    <vstack spacing={0} background={colors.page}>
      {#if playError || playbackState?.error}
        <txt font="footnote" color="red" padding={8}>{playError || playbackState?.error}</txt>
      {/if}
      {#if remoteTrack}
        <rectangle fill={colors.border} height={1} maxwidth="infinity" a11yhidden />
        {@render playbackBar(remoteTrack)}
        {#if playbackState && playbackState.duration > 0}
          {@const progress = Math.min(1, Math.max(0, playbackState.position / playbackState.duration))}
          <zstack alignment="leading" height={2} maxwidth="infinity" background={colors.muted} clipped a11yhidden>
            <rectangle fill={colors.accent} height={2} width={progress * env.viewportWidth} />
          </zstack>
        {/if}
      {/if}
    </vstack>
  {/if}
{/snippet}

<navstack onpop={(depth) => (path = path.slice(0, depth))}>
  <screen title="Home" navbarvisibility="hidden">
    <vstack spacing={0} background={colors.page} maxheight="infinity">
      <scrollview maxheight="infinity" indicators={false} onrefresh={refreshExplore}>
        <lazyvstack alignment="leading" spacing={28} padding={{ horizontal: gutter, top: 12, bottom: 40 }}
          maxwidth="infinity" framealignment="leading">
          <hstack alignment="center" spacing={12} maxwidth="infinity">
            <txt font="largeTitle" fontname={displayFont} size={42} tracking={-1.3} a11ytraits="header"
              maxwidth="infinity" framealignment="leading">Home</txt>
            <btn variant="plain" width={44} height={44}
               pressed={{ opacity: 0.72 }} onclick={() => (searchOpen = true)} a11ylabel="Search music">
              <sfsymbol name="magnifyingglass" size={22} color={colors.foreground} a11yhidden />
            </btn>
          </hstack>
          {#if explore.isPending && feed.isPending}
            <progressview>Loading music</progressview>
          {/if}
          {#if firstGenreShelf}
            <GenreShelf shelf={firstGenreShelf} onopen={open} />
          {/if}
          {#if releaseShelf}
            {@render shelfView(releaseShelf, Infinity)}
          {/if}
          {#each explore.data?.genres?.slice(1) ?? [] as shelf (shelf.id)}
            <GenreShelf {shelf} onopen={open} />
          {/each}
          {#each explore.data?.charts ?? [] as shelf (shelf.id)}
            {#if shelf !== releaseShelf}
              {@render shelfView(shelf, Infinity)}
            {/if}
          {/each}
          {#if explore.isError || (explore.data && (!explore.data.genres || !explore.data.charts))}
            <vstack alignment="leading" spacing={8}>
              <txt color="red">{explore.error?.message ?? "Some Explore sections could not load."}</txt>
              <btn minheight={44} disabled={explore.isFetching} onclick={() => explore.refetch()}>Try again</btn>
            </vstack>
          {/if}
          {#if genres.length}
            <lazyvstack alignment="leading" spacing={0}>
              {#each genres.slice(0, genreCount) as genre (genre.id)}
                <GenreAlbums {api} {genre} onopen={open} />
              {/each}
              {#if genreCount < genres.length}
                <btn variant="plain" minheight={44} maxwidth="infinity"
                  pressed={{ opacity: 0.72 }} onclick={() => (genreCount += 6)}>
                  <txt font="subheadline" weight="semibold" color={colors.foreground} maxwidth="infinity"
                    padding={{ vertical: 10 }}>More genres</txt>
                </btn>
              {/if}
            </lazyvstack>
          {/if}
          {#each feed.data?.pages ?? [] as page (page.page)}
            {#each page.sections as shelf (shelf.id)}
              {@render shelfView(shelf)}
            {/each}
          {/each}
          {#if feed.isError && !feed.data}
            <vstack alignment="leading" spacing={8}>
              <txt color="red">{feed.error.message}</txt>
              <btn minheight={44} disabled={feed.isFetching} onclick={() => feed.refetch()}>Try again</btn>
            </vstack>
          {:else if feed.hasNextPage}
            <vstack spacing={8} maxwidth="infinity">
              {#if feed.isFetchNextPageError}<txt color="red">{feed.error?.message}</txt>{/if}
              <btn variant="plain" minheight={44} maxwidth="infinity"
                pressed={{ opacity: 0.72 }} disabled={feed.isFetching} onclick={() => feed.fetchNextPage()}>
                <txt font="subheadline" weight="semibold" color={colors.foreground} maxwidth="infinity"
                  padding={{ vertical: 10 }}>
                  {feed.isFetchingNextPage ? "Loading more…" : feed.isFetchNextPageError ? "Try again" : "Show more"}
                </txt>
              </btn>
            </vstack>
          {/if}
        </lazyvstack>
      </scrollview>
      {@render playbackControls()}
    </vstack>
  </screen>
  {#each path as item, depth (`${depth}:${item.kind}:${item.id}`)}
    <screen title={item.title} titledisplaymode="inline" navbarbackground={colors.page}>
      <vstack spacing={0} background={colors.page} maxheight="infinity">
        <scrollview maxheight="infinity" indicators={false}>
          <lazyvstack alignment="leading" spacing={28} padding={{ horizontal: gutter, top: 16, bottom: 40 }}
            maxwidth="infinity" framealignment="leading">
            <Detail {api} {item} onopen={open} onplay={play} currentId={current?.id} {openingId} {playing} />
          </lazyvstack>
        </scrollview>
        {@render playbackControls()}
      </vstack>
    </screen>
  {/each}
</navstack>

<sheet bind:presented={searchOpen}>
  <navstack>
    <screen title="Search" navbarbackground={colors.page}>
      <toolbar placement="trailing">
        <btn onclick={() => (searchOpen = false)}>Done</btn>
      </toolbar>
      <searchable
        bind:value={searchQuery}
        prompt="Song or artist"
        placement="navigationBarDrawer"
        drawer="always"
        onsubmit={runSearch}
      />
      <vstack spacing={0} background={colors.page} maxheight="infinity">
        <scrollview maxheight="infinity" indicators={false}>
          <vstack alignment="leading" spacing={16} padding={{ horizontal: gutter, top: 16, bottom: 32 }}
            maxwidth="infinity" framealignment="leading">
            {#if searchQuery.trim().length > 150}
              <txt color="secondary">Use 150 characters or fewer.</txt>
            {:else if searching}
              <progressview>Searching for {searchedFor}…</progressview>
            {:else if searchError}
              <txt color="red">{searchError}</txt>
            {:else if searchedFor}
              {#if searchResults.length}
                <MusicShelf
                  shelf={{ id: "explore-search", title: "", tracks: searchResults, items: [] }}
                  onopen={open}
                  onplay={play}
                  currentId={current?.id}
                  {openingId}
                  {playing}
                  limit={Infinity}
                />
              {:else}
                <txt color="secondary">No tracks found for “{searchedFor}”.</txt>
              {/if}
            {:else}
              <txt color="secondary">Search for songs or artists in the catalog.</txt>
            {/if}
          </vstack>
        </scrollview>
        {@render playbackControls()}
      </vstack>
    </screen>
  </navstack>
</sheet>
