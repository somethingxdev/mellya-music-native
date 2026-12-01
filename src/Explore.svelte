<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { env } from "@sveltenative/swiftui/env";
  import type { CatalogItem, Track } from "./lib/catalog";
  import { player } from "./lib/player.svelte";
  import Detail from "./catalog/Detail.svelte";
  import Cover from "./catalog/Cover.svelte";
  import SimilarTracks from "./catalog/SimilarTracks.svelte";
  import { catalogPageQuery } from "./lib/queries";
  import { canPlayTrack } from "./lib/catalog";
  import picks from "./catalog/artist-picks.json";
  import { onDestroy } from "svelte";
  import HomeDiscovery from "./catalog/HomeDiscovery.svelte";
  import BrowseCatalog from "./catalog/BrowseCatalog.svelte";
  import { catalogColors } from "./catalog/style";

  let { api, userId, favorites = [], catalog = false, activeTab = true, path = $bindable([]), onsearch, onplay, avatar }: {
    avatar?: import("svelte").Snippet;
    favorites?: CatalogItem[]; catalog?: boolean; activeTab?: boolean;
    api: SupabaseClient | null; userId?: string; path?: CatalogItem[];
    onsearch?: () => void; onplay: (track: Track, queue: Track[]) => void;
  } = $props();
  const client = useQueryClient();
  let mixing = $state(false);
  let active = true;
  onDestroy(() => { active = false; });
  let mixError = $state("");
  async function playFavorites() {
    if (mixing) return;
    mixing = true; mixError = "";
    try {
      const groups = await Promise.allSettled(favorites.map(async a => picks.find(p => p.artist.id === a.id)?.tracks ??
        (await client.fetchQuery(catalogPageQuery(api, a))).sections.flatMap(s => s.tracks)));
      const tracks = groups.flatMap(r => r.status === "fulfilled" ? [r.value.filter(canPlayTrack).slice(0, 5)] : []);
      const queue = [...new Map(Array.from({length: 5}, (_, i) => tracks.flatMap(t => t[i] ?? [])).flat().map(t => [t.id, t])).values()];
      if (!active) return;
      if (queue.length) onplay(queue[0], queue);
      else mixError = "No playable tracks found. Try again or open an artist.";
    } finally { mixing = false; }
  }
  const colors = $derived(catalogColors());
  const gutter = $derived(env.viewportWidth >= 700 ? 32 : 20);
  function open(item: CatalogItem) {
    path = [...path, item];
  }
</script>

<navstack onpop={(depth) => (path = path.slice(0, depth))}>
  <screen title={catalog ? "Explore" : "Home"} navbarvisibility={catalog ? "visible" : "hidden"}>
    <vstack spacing={0} background={colors.page} maxheight="infinity">
      <scrollview maxheight="infinity" indicators={false}
        {...(!catalog && userId ? { onrefresh: () => client.invalidateQueries({ queryKey: ["history", userId] }) } : {})}>
        <lazyvstack alignment="leading" spacing={28} padding={{ horizontal: gutter, top: 12, bottom: 40 }}
          maxwidth="infinity" framealignment="leading">
          {#if catalog}
            <BrowseCatalog {api} {activeTab} onopen={open} {onplay} />
          {:else}
          <hstack spacing={10} maxwidth="infinity">
          <btn variant="plain" maxwidth="infinity" a11ylabel="Search music" onclick={onsearch}>
            <hstack spacing={10} minheight={46} maxwidth="infinity" framealignment="leading"
              padding={{ horizontal: 16 }} radius={23} background={colors.card}>
              <sfsymbol name="magnifyingglass" size={17} color={colors.caption} a11yhidden />
              <txt font="subheadline" color={colors.caption}>Search songs or artists</txt>
            </hstack>
          </btn>
          {@render avatar?.()}
          </hstack>
          {#if favorites.length}
            <vstack alignment="leading" spacing={10}>
              <txt font="title2" weight="bold" a11ytraits="header">Your artists</txt>
              <btn variant="prominent" tint={colors.accent} disabled={mixing} onclick={playFavorites}>{mixing ? "Preparing mix…" : "Play your artist mix"}</btn>
              {#if mixError}<txt color={colors.caption}>{mixError}</txt>{/if}
              <scrollview axes="horizontal" indicators={false}><hstack spacing={12}>
                {#each favorites as artist (artist.id)}
                  <btn variant="plain" onclick={() => open(artist)}><vstack width={92} spacing={6}>
                    <Cover src={artist.thumbnail} size={80} radius={40} symbol="person.fill" />
                    <txt font="caption" weight="semibold" lines={2}>{artist.title}</txt>
                  </vstack></btn>
                {/each}
              </hstack></scrollview>
            </vstack>
          {/if}
          {#if favorites[0]}<SimilarTracks {api} seed={favorites[0]} {onplay} />{/if}
          <HomeDiscovery {api} {userId} onopen={open} {onplay} />
          {/if}
        </lazyvstack>
      </scrollview>
    </vstack>
  </screen>
  {#each path as item, depth (`${depth}:${item.kind}:${item.id}`)}
    <screen title={item.title} titledisplaymode="inline" navbarbackground={colors.page}>
      <vstack spacing={0} background={colors.page} maxheight="infinity">
        <scrollview maxheight="infinity" indicators={false}>
          <lazyvstack alignment="leading" spacing={28} padding={{ horizontal: gutter, top: 16, bottom: 40 }}
            maxwidth="infinity" framealignment="leading">
              <Detail {api} {item} onopen={open} {onplay} currentId={player.current?.id}
                openingId={player.opening} playing={player.state?.playing ?? false} />
          </lazyvstack>
        </scrollview>
      </vstack>
    </screen>
  {/each}
</navstack>
