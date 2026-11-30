<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { createInfiniteQuery, createQuery } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { env } from "swiftui-svelte/env";
  import { nativeModule, type NativeTypes } from "swiftui-svelte/native";
  import {
    getExplore,
    getFeedPage,
    playCatalogTrack,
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
  import { catalogColors, cossRadius, displayFont, mediumFont, textFont } from "./catalog/style";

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
  const colors = $derived(catalogColors());
  const gutter = $derived(env.viewportWidth >= 700 ? 32 : 16);
  let path = $state.raw<CatalogItem[]>([]);

  let searchOpen = $state(false);
  let searchQuery = $state("");
  let searchedFor = $state("");
  let searching = $state(false);
  let searchError = $state("");
  let searchResults = $state.raw<Track[]>([]);
  let searchRequest: AbortController | undefined;

  const playback = nativeModule("playback");
  let playbackState = $state.raw<NativeTypes.PlaybackState>();
  const current = $derived(playbackState?.tracks[playbackState.index ?? -1]);
  const remoteTrack = $derived(current?.id.startsWith("demo-") ? undefined : current);
  const playing = $derived(playbackState?.playing ?? false);
  let openingId = $state<string>();
  let playError = $state("");
  let request: AbortController | undefined;
  let openTimer: ReturnType<typeof setTimeout> | undefined;

  onMount(() => {
    const unsubscribe = playback.on("changed", (next) => (playbackState = next));
    let mounted = true;
    void playback.snapshot().then(
      (snapshot) => { if (mounted) playbackState ??= snapshot; },
      (error: unknown) => { if (mounted) playError = message(error); },
    );
    return () => {
      mounted = false;
      unsubscribe();
      request?.abort();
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
    playError = "";
    if (current?.id === track.id && !playbackState?.error) {
      request?.abort();
      openingId = undefined;
      if (openSheet) {
        if (!playing) {
          try {
            await playback.toggle();
          } catch (error) {
            playError = message(error);
            return;
          }
        }
        openPlayer();
        return;
      }
      try {
        await playback.toggle();
      } catch (error) {
        playError = message(error);
      }
      return;
    }
    request?.abort();
    const controller = new AbortController();
    request = controller;
    openingId = track.id;
    try {
      await playCatalogTrack(api, track, controller.signal, queue);
      if (!controller.signal.aborted && openSheet) openPlayer();
    } catch (error) {
      if (!controller.signal.aborted) playError = message(error);
    } finally {
      if (request === controller) openingId = undefined;
    }
  }
</script>

{#snippet shelfView(shelf: Shelf, limit?: number)}
  <MusicShelf {shelf} onopen={open} onplay={play} currentId={current?.id} {openingId} {playing} {limit} />
{/snippet}

{#snippet playbackBar(track: Track)}
  <hstack spacing={8} padding={{ horizontal: 12, vertical: 8 }} background={colors.card}
    radius={cossRadius.card} border={{ color: colors.border, width: 1 }}
    shadow={{ color: "#00000018", radius: 10, y: 4 }} maxwidth="infinity">
    <btn variant="plain" onclick={openPlayer} a11ylabel={`Open player, ${track.title}`} maxwidth="infinity">
      <hstack spacing={12} maxwidth="infinity" minheight={44}>
        <Cover src={track.thumbnail} size={40} radius={8} />
        <vstack alignment="leading" spacing={2} maxwidth="infinity" framealignment="leading">
          <txt font="subheadline" fontname={mediumFont} size={14} lines={1}>{track.title}</txt>
          {#if track.artist}
            <txt font="caption" fontname={textFont} size={12} color={colors.caption} lines={1}>{track.artist}</txt>
          {/if}
        </vstack>
      </hstack>
    </btn>
    <btn variant="plain" width={44} height={44} onclick={() => play(track, undefined, false)}
      a11ylabel={playing ? "Pause" : "Play"}>
      <sfsymbol name={playing ? "pause.circle.fill" : "play.circle.fill"} font="largeTitle" a11yhidden />
    </btn>
  </hstack>
{/snippet}

{#snippet playbackControls()}
  {#if remoteTrack || playError}
    <vstack spacing={6} padding={{ horizontal: 8, bottom: 8 }} background={colors.page}>
      {#if playError || playbackState?.error}
        <txt font="footnote" color="red">{playError || playbackState?.error}</txt>
      {/if}
      {#if remoteTrack}
        {@render playbackBar(remoteTrack)}
      {/if}
    </vstack>
  {/if}
{/snippet}

<navstack onpop={(depth) => (path = path.slice(0, depth))}>
  <screen title="Explore" navbarvisibility="hidden">
    <vstack spacing={0} background={colors.page} maxheight="infinity">
      {#if (explore.isPending && !explore.isError) || (feed.isPending && !feed.isError)}
        <hstack maxwidth="infinity" framealignment="leading">
          <rectangle fill="primary" width={72} height={2} a11ylabel="Loading Explore" />
        </hstack>
      {/if}
      <scrollview maxheight="infinity" indicators={false} onrefresh={refreshExplore}>
        <lazyvstack alignment="leading" spacing={48} padding={{ horizontal: gutter, top: 24, bottom: 48 }}
          maxwidth="infinity" framealignment="leading">
          <hstack alignment="center" spacing={12} maxwidth="infinity">
            <txt font="largeTitle" fontname={displayFont} size={36} tracking={-0.9} a11ytraits="header"
              maxwidth="infinity" framealignment="leading">Explore</txt>
            <btn variant="plain" width={40} height={40} background={colors.card}
              radius={cossRadius.lg} border={{ color: colors.border, width: 1 }}
              pressed={{ opacity: 0.72 }} onclick={() => (searchOpen = true)} a11ylabel="Search music">
              <sfsymbol name="magnifyingglass" size={17} color={colors.foreground} a11yhidden />
            </btn>
          </hstack>
          {#each explore.data?.genres ?? [] as shelf (shelf.id)}
            <GenreShelf {shelf} onopen={open} />
          {/each}
          {#each explore.data?.charts ?? [] as shelf (shelf.id)}
            {@render shelfView(shelf, Infinity)}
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
                <btn variant="plain" minheight={40} maxwidth="infinity" background={colors.card}
                  radius={cossRadius.lg} border={{ color: colors.border, width: 1 }}
                  pressed={{ opacity: 0.72 }} onclick={() => (genreCount += 6)}>
                  <txt fontname={mediumFont} size={14} color={colors.foreground} maxwidth="infinity"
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
              <btn variant="plain" minheight={40} maxwidth="infinity" background={colors.card}
                radius={cossRadius.lg} border={{ color: colors.border, width: 1 }}
                pressed={{ opacity: 0.72 }} disabled={feed.isFetching} onclick={() => feed.fetchNextPage()}>
                <txt fontname={mediumFont} size={14} color={colors.foreground} maxwidth="infinity"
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
    <screen title={item.title} titledisplaymode="inline">
      <vstack spacing={0} background={colors.page} maxheight="infinity">
        <scrollview maxheight="infinity" indicators={false}>
          <lazyvstack alignment="leading" spacing={40} padding={{ horizontal: gutter, top: 16, bottom: 48 }}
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
    <screen title="Search">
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
