<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { createInfiniteQuery } from "@tanstack/svelte-query";
  import { env } from "@sveltenative/swiftui/env";
  import { onMount } from "svelte";
  import { canPlayTrack, type CatalogItem, type Track } from "../lib/catalog";
  import { libraryPageOptions } from "../lib/queries";
  import { playback, player } from "../lib/player.svelte";
  import picks from "./artist-picks.json";
  import Cover from "./Cover.svelte";
  import MusicShelf from "./MusicShelf.svelte";
  import { catalogColors, displayFont } from "./style";

  let { api, userId, onopen, onplay }: {
    api: SupabaseClient | null; userId?: string;
    onopen: (item: CatalogItem) => void; onplay: (track: Track, queue: Track[]) => void;
  } = $props();
  const history = createInfiniteQuery(() => libraryPageOptions(api, userId, "history"));
  let guest = $state.raw<Track[]>([]);
  onMount(() => {
    if (userId) return;
    const key = "mellya.guest.recent";
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(saved)) guest = saved.filter(t => t && typeof t.title === "string" && canPlayTrack(t)).slice(0, 20);
    } catch { /* Storage is optional for guest playback. */ }
    return playback.on("listened", track => {
      if (!canPlayTrack(track)) return;
      guest = [track, ...guest.filter(t => t.id !== track.id)].slice(0, 20);
      try { localStorage.setItem(key, JSON.stringify(guest)); } catch { /* Keep this session's listens. */ }
    });
  });
  const recent = $derived(userId ? [...new Map(history.data?.pages.flat().map(({track}) => [track.id, track])).values()].filter(canPlayTrack) : guest);
  const tracksById = new Map(picks.flatMap(pick => pick.tracks.map(track => [track.id, track] as const)));
  const tracksFor = (...ids: string[]) => ids.flatMap(id => tracksById.get(id) ?? []);
  const rapRotation = tracksFor("CQ34QxGWj4I", "H4RELGc9su8", "tqxRidAWER8", "jo_sp22BbvE");
  const afterHours = tracksFor("8B3Pz_2H6H8", "XKkV2j9DbIQ", "wku2PjKQcA4", "aVbg4uInGX0");
  const essentials = picks.find(pick => pick.artist.title === "Eminem")?.tracks ?? [];
  const westCoast = picks.find(pick => pick.artist.title === "Kendrick Lamar")?.tracks ?? [];
  const mixes = $derived([
    { title: recent.length ? "Replay mix" : "Rap rotation", tint: "#59368c", tracks: recent.length ? recent : rapRotation },
    { title: "After hours", tint: "#984752", tracks: afterHours },
    { title: "Eminem essentials", tint: "#7d482c", tracks: essentials },
    { title: "West Coast", tint: "#23595c", tracks: westCoast },
  ].filter(mix => mix.tracks.length));
  const columns = $derived(env.fontScale > 1.4 ? 1 : 2);
  const colors = $derived(catalogColors());
</script>

<vstack alignment="leading" spacing={12} maxwidth="infinity">
  <txt font="title2" fontname={displayFont} a11ytraits="header">Made for you</txt>
  <lazyvgrid {columns} spacing={8}>
    {#each mixes as mix (mix.title)}
      <btn variant="plain" onclick={() => onplay(mix.tracks[0], mix.tracks)} a11ylabel={`Play ${mix.title}, ${mix.tracks.length} songs`}>
        <vstack alignment="leading" spacing={5} maxwidth="infinity" framealignment="leading"
          padding={14} background={mix.tint as `#${string}`} radius={18}>
          <txt font="headline" color="white" lines={2}>{mix.title}</txt>
          <txt font="caption" color="white">{mix.tracks.length} songs</txt>
          <hstack spacing={-8} padding={{top: 6}} a11yhidden>
            {#each mix.tracks.slice(0,3) as track (track.id)}
              <Cover src={track.thumbnail} size={38} radius={19} bordered={false} />
            {/each}
          </hstack>
        </vstack>
      </btn>
    {/each}
  </lazyvgrid>
</vstack>
<vstack alignment="leading" spacing={12}>
  <txt font="title2" fontname={displayFont} a11ytraits="header">Popular artists</txt>
  <scrollview axes="horizontal" indicators={false}>
    <lazyhstack spacing={12}>
      {#each picks as {artist} (artist.id)}
        <btn variant="plain" onclick={() => onopen({...artist, kind: "artist"})} a11ylabel={`Open ${artist.title}`}>
          <vstack alignment="leading" spacing={7} width={142}>
            <Cover src={artist.thumbnail} size={142} height={180} radius={20} bordered={false} symbol="person.fill" />
            <txt font="headline">{artist.title}</txt>
          </vstack>
        </btn>
      {/each}
    </lazyhstack>
  </scrollview>
</vstack>
<vstack alignment="leading" spacing={12} maxwidth="infinity">
  <txt font="title2" fontname={displayFont} a11ytraits="header">Recently played</txt>
  {#if recent.length}
    <MusicShelf shelf={{id: "recent", title: "", items: [], tracks: recent.slice(0, 8)}} {onopen} {onplay}
      currentId={player.current?.id} openingId={player.opening} playing={player.state?.playing} />
  {:else if userId && history.isFetching}
    <progressview a11ylabel="Loading recent tracks" />
  {:else if userId && history.isError}
    <btn onclick={() => history.refetch()}>Retry loading history</btn>
  {:else}
    <txt font="subheadline" color={colors.caption}>Listen to a song for 30 seconds to see it here.</txt>
  {/if}
</vstack>
