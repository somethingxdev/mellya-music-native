<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { createQuery } from "@tanstack/svelte-query";
  import { env } from "swiftui-svelte/env";
  import type { CatalogItem, Track } from "../lib/catalog";
  import { catalogPageQuery } from "../lib/queries";
  import Cover from "./Cover.svelte";
  import MusicShelf from "./MusicShelf.svelte";
  import { catalogColors, displayFont, textFont } from "./style";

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
  const size = $derived(env.viewportWidth >= 650 ? 192 : 144);
</script>

{#if page.isPending && page.isFetching}
  <rectangle fill="primary" width={72} height={2} a11ylabel={`Loading ${item.title}`} />
{/if}
<vstack alignment="leading" spacing={12}>
  {#if thumbnail}
    <Cover src={thumbnail} {size} radius={item.kind === "artist" ? size / 2 : 10} />
  {/if}
  <txt font="largeTitle" fontname={displayFont} size={item.kind === "category" ? 48 : 36}
    tracking={-0.9} a11ytraits="header">{title}</txt>
  {#if subtitle}
    <txt font="body" fontname={textFont} size={16} color={catalogColors().caption}>{subtitle}</txt>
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
