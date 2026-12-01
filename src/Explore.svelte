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
  import { catalogColors, displayFont } from "./catalog/style";

  let { api, userId, favorites = [], catalog = false, activeTab = true, onplay, avatar }: {
    avatar?: import("svelte").Snippet;
    favorites?: CatalogItem[]; catalog?: boolean; activeTab?: boolean;
    api: SupabaseClient | null; userId?: string;
    onplay: (track: Track, queue: Track[]) => void;
  } = $props();
  const client = useQueryClient();
  let path = $state.raw<CatalogItem[]>([]);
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
           <imageview matchedid="brand" name="MellyaLogo" fit="fit" renderingmode="template" color={colors.foreground} width={96} height={32} label="Mellya" />
           <spacer />
          {@render avatar?.()}
          </hstack>
          {#if favorites.length}
            <vstack alignment="leading" spacing={10}>
              <txt font="title2" fontname={displayFont} a11ytraits="header">Popular Artists</txt>
              <scrollview axes="horizontal" indicators={false}><lazyhstack spacing={12}>
                {#each favorites as artist (artist.id)}
                  <btn variant="plain" onclick={() => open(artist)} a11ylabel={`Open ${artist.title}`}><vstack alignment="leading" width={142} spacing={7}>
                    <Cover src={artist.thumbnail} size={142} height={180} radius={20} bordered={false} symbol="person.fill" />
                    <txt font="headline" lines={2}>{artist.title}</txt>
                  </vstack></btn>
                {/each}
              </lazyhstack></scrollview>
            </vstack>
            <vstack alignment="leading" spacing={10}>
              <txt font="title2" fontname={displayFont} a11ytraits="header">Your Mix</txt>
              <btn variant="plain" disabled={mixing} onclick={playFavorites} a11ylabel="Play your artist mix">
                <hstack spacing={12} maxwidth="infinity" padding={14} background={colors.card} radius={16}>
                  <sfsymbol name="play.circle.fill" size={36} color={colors.foreground} />
                  <vstack alignment="leading" spacing={3} maxwidth="infinity" framealignment="leading">
                    <txt font="headline">{mixing ? "Preparing mix…" : "Play mix"}</txt>
                    <txt font="caption" color={colors.caption} lines={2}>{favorites.map(a => a.title).join(" · ")}</txt>
                  </vstack>
                </hstack>
              </btn>
              {#if mixError}<txt color={colors.caption}>{mixError}</txt>{/if}
            </vstack>
          {/if}
          <HomeDiscovery {api} {userId} onopen={open} {onplay} />
          {#if favorites[0]}<SimilarTracks {api} seed={favorites[0]} {onplay} />{/if}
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
