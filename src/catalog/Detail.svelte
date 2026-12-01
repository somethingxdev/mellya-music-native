<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { createQuery } from "@tanstack/svelte-query";
  import { env } from "@sveltenative/swiftui/env";
  import type { CatalogItem, Track } from "../lib/catalog";
  import { catalogPageQuery } from "../lib/queries";
  import Cover from "./Cover.svelte";
  import ScreenSpinner from "../ScreenSpinner.svelte";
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
  const sections = $derived(page.data?.sections ?? []);
  const artist = $derived(item.kind === "artist");
  const top = $derived(artist ? sections.find(s => /^(top songs|songs)$/i.test(s.title) && s.tracks.length) : undefined);
  const queue = $derived((top ?? sections.find(s => s.tracks.length))?.tracks ?? []);
  const latest = $derived(artist ? sections.find(s => /^(latest|new) releases?$/i.test(s.title)) : undefined);
  const year = (it: CatalogItem) => Number(it.subtitle?.match(/\b(?:19|20)\d{2}\b/)?.[0] ?? 0);
  const recent = $derived.by(() => {
    if (!artist || latest) return [];
    const releases = sections.filter(s => /^(albums|singles\b.*|eps)$/i.test(s.title)).flatMap(s => s.items)
      .filter(it => it.kind === "album");
    const newest = Math.max(0, ...releases.map(year));
    if (!newest) return releases.slice(0, 1);
    return releases.filter((it, i) => year(it) === newest && releases.findIndex(other => other.id === it.id) === i);
  });
  const release = $derived(recent[0]);
  const shelves = $derived([...(latest ? [latest] : []), ...(top ? [top] : []), ...sections.filter(s => s !== latest && s !== top)]);
  const collection = $derived(item.kind === "album" || item.kind === "playlist");
</script>

{#if page.isLoading}
  <ScreenSpinner />
{:else}
<scrollview maxheight="infinity" indicators={false} background={colors.page}>
<lazyvstack alignment="leading" spacing={28} padding={{ horizontal: env.viewportWidth >= 700 ? 32 : 20, top: 16, bottom: 40 }} maxwidth="infinity" framealignment="leading">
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
    <btn variant="plain" minheight={44}
      pressed={{ opacity: 0.72 }} disabled={openingId === queue[0].id}
      onclick={() => onplay(queue[0], queue)} a11ylabel={`Play ${title}`}>
      <hstack spacing={8} minheight={44} padding={{ horizontal: 28 }}
        background={artist ? colors.accent : undefined} radius={22} tint={artist ? colors.page : colors.accent}>
        {#if openingId === queue[0].id}
          <progressview controlsize="small" a11ylabel="Opening track" />
        {:else}
          <sfsymbol name="play.fill" size={13} color={artist ? colors.page : colors.accent} a11yhidden />
          <txt font="headline" color={artist ? colors.page : colors.accent}>Play</txt>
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
  {#if recent.length > 1}
    <MusicShelf shelf={{ id: "recent-releases", title: "Recent releases", items: recent, tracks: [] }} {onopen} />
  {:else if release}
    <vstack alignment="leading" spacing={10} maxwidth="infinity" framealignment="leading">
      <txt font="title2" fontname={displayFont} a11ytraits="header">{year(release) ? "Latest release" : "Featured release"}</txt>
      <btn variant="plain" onclick={() => release && onopen(release)}>
        <hstack spacing={14} padding={12} maxwidth="infinity" background={colors.card} radius={16}>
          <Cover src={release.thumbnail} size={88} radius={8} />
          <vstack alignment="leading" spacing={4} maxwidth="infinity" framealignment="leading">
            <txt font="headline" lines={2}>{release.title}</txt>
            {#if release.subtitle}<txt font="footnote" color={colors.caption} lines={2}>{release.subtitle}</txt>{/if}
          </vstack>
          <sfsymbol name="chevron.right" size={14} color={colors.caption} a11yhidden />
        </hstack>
      </btn>
    </vstack>
  {/if}
  {#each shelves as shelf (shelf.id)}
    <MusicShelf {shelf} {onopen} {onplay} {currentId} {openingId} {playing} />
  {:else}
    <txt color="secondary">No music found here.</txt>
  {/each}
{/if}
</lazyvstack>
</scrollview>
{/if}
