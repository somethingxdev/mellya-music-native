<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { createQuery } from "@tanstack/svelte-query";
  import { env } from "@sveltenative/swiftui/env";
  import type { CatalogItem, Track } from "../lib/catalog";
  import { catalogPageQuery } from "../lib/queries";
  import Cover from "./Cover.svelte";
  import MusicShelf from "./MusicShelf.svelte";
  import { catalogColors, coverRadius, displayFont } from "./style";

  let { api, item, onopen, onplay, currentId, openingId, playing }: {
    api: SupabaseClient | null;
    item: CatalogItem;
    onopen: (item: CatalogItem) => void;
    onplay: (track: Track, queue: Track[]) => void;
    currentId?: string;
    openingId?: string;
    playing: boolean;
  } = $props();

  const page = createQuery(() => catalogPageQuery(api, item));
  const thumbnail = $derived(page.data?.thumbnail ?? item.thumbnail);
  const title = $derived(page.data?.title || item.title);
  const subtitle = $derived(page.data?.subtitle ?? item.subtitle);
  const size = $derived(env.viewportWidth >= 650 ? 236 : 188);
  const colors = $derived(catalogColors());
  const queue = $derived(page.data?.sections.find((shelf) => shelf.tracks.length)?.tracks ?? []);
  const collection = $derived(item.kind === "album" || item.kind === "playlist");
</script>

{#if page.isPending && page.isFetching}
  <progressview>Loading {item.title}</progressview>
{/if}
<vstack alignment="center" spacing={12} maxwidth="infinity">
  {#if thumbnail}
    <Cover src={thumbnail} {size} radius={item.kind === "artist" ? size / 2 : coverRadius} />
  {/if}
  <txt font={thumbnail ? "title" : "largeTitle"} fontname={displayFont} alignment="center"
    tracking={-0.6} a11ytraits="header">{title}</txt>
  {#if subtitle}
    <txt font="subheadline" color={colors.caption} alignment="center">{subtitle}</txt>
  {/if}
  {#if (collection || item.kind === "artist") && queue.length}
    <btn variant="plain" minheight={44} padding={{ horizontal: 28 }}
      pressed={{ opacity: 0.72 }} disabled={openingId === queue[0].id}
      onclick={() => onplay(queue[0], queue)} a11ylabel={`Play ${title}`}>
      <hstack spacing={8}>
        {#if openingId === queue[0].id}
          <progressview controlsize="small">Opening…</progressview>
        {:else}
          <sfsymbol name="play.fill" size={13} color={colors.accent} a11yhidden />
          <txt font="headline" color={colors.accent}>Play</txt>
        {/if}
      </hstack>
    </btn>
  {/if}
</vstack>
{#if page.isPaused && !page.data}
  <txt color="secondary">You’re offline. This page will load when you reconnect.</txt>
{:else if page.isError && !page.data}
  <vstack alignment="leading" spacing={12}>
    <txt color="red">{page.error.message}</txt>
    <btn minheight={44} onclick={() => page.refetch()}>Try again</btn>
  </vstack>
{:else if page.data}
  {#each page.data.sections as shelf (shelf.id)}
    <MusicShelf {shelf} {onopen} {onplay} {currentId} {openingId} {playing} />
  {:else}
    <txt color="secondary">No music found here.</txt>
  {/each}
{/if}
