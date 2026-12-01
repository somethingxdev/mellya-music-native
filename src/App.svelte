<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { withAnimation } from "@sveltenative/swiftui";
  import { env } from "@sveltenative/swiftui/env";
  import type { DragValue } from "@sveltenative/swiftui/elements";
  import Explore from "./Explore.svelte";
  import { ModeWatcher } from "@sveltenative/swiftui/mode-watcher";
  import Settings from "./Settings.svelte";
  import ArtistWelcome from "./ArtistWelcome.svelte";
  import { artists } from "./lib/taste";
  import Collection from "./Collection.svelte";
  import NowPlaying from "./NowPlaying.svelte";
  import MiniPlayer from "./MiniPlayer.svelte";
  import SearchSheet from "./SearchSheet.svelte";
  import { connectPlaybackBridge, customCatalogServer, type CatalogItem, type Track } from "./lib/catalog";
  import { connectLibrary, recordListen } from "./lib/library";
  import { playback, player } from "./lib/player.svelte";
  import { queryClient } from "./lib/queries";
  import { displayFont, catalogColors, playerSurface } from "./catalog/style";

  let selection = $state<string | number>("explore");
  let expanded = $state(false);
  let inline = $state(false);
  let editingTaste = $state(false);
  let settings = $state(false);
  let path = $state.raw<CatalogItem[]>([]);
  let api = $state.raw<SupabaseClient | null>(null);
  let user = $state.raw<User | null>(null);
  let ready = $state(false);
  let connectionError = $state("");
  let returnToExplore = false;
  let historyError = $state("");

  function setExpanded(next: boolean) {
    if (next === expanded) return;
    if (env.reduceMotion) expanded = next;
    else withAnimation(() => { expanded = next; }, { type: "easeInOut", duration: 340 });
  }

  function openPlayer() { setExpanded(true); }

  function dragHandle({ phase, translation }: DragValue) {
    if (phase !== "ended" || Math.abs(translation.y) < 24 || Math.abs(translation.y) < Math.abs(translation.x)) return;
    setExpanded(translation.y < 0);
  }

  async function play(track: Track, queue: Track[]) {
    if (await player.select(api, track, queue)) openPlayer();
  }

  onMount(() => player.connect());

  onMount(() => {
    try {
      api = connectLibrary();
      if (api) {
        const { data } = api.auth.onAuthStateChange((_event, session) => {
          if (user && user.id !== session?.user.id) {
            editingTaste = false;
            settings = false;
            void player.command(() => playback.clear());
            for (const table of ["likes", "history", "likedTrack"]) {
              queryClient.removeQueries({ queryKey: [table, user.id] });
            }
            historyError = "";
            setExpanded(false);
            if (selection === "search" || selection === "catalog") selection = "explore";
            queryClient.removeQueries({ queryKey: ["searchTracks"] });
            queryClient.removeQueries({ queryKey: ["searchArtist"] });
          }
          if (user?.id !== session?.user.id) path = [];
          user = session?.user ?? null;
          ready = true;
          if (user && returnToExplore) {
            returnToExplore = false;
            if (selection === "likes") selection = "explore";
          }
        });
        return () => data.subscription.unsubscribe();
      }
    } catch (error) {
      api = null;
      connectionError = error instanceof Error ? error.message : "Could not restore your Mellya account.";
    }
    ready = true;
  });

  const userId = $derived(user?.id);

  $effect(() => {
    if (!customCatalogServer || !api || !userId) return;
    return connectPlaybackBridge(api);
  });

  $effect(() => {
    const client = api, id = userId;
    if (!client || !id) return;
    return playback.on("listened", (track) => {
      void recordListen(client, id, track).then(
        () => {
          if (userId !== id) return;
          historyError = "";
          void queryClient.invalidateQueries({ queryKey: ["history", id] });
        },
        () => { if (userId === id) historyError = `Could not save “${track.title}” to history.`; },
      );
    });
  });
</script>

{#snippet avatar()}
  <btn variant="plain" width={46} height={46} a11ylabel="Open settings" onclick={() => settings = true}>
    <zstack width={44} height={44} radius={22} background={catalogColors().card}>
      {#if user?.email}
        <txt font="headline" color={catalogColors().accent}>{user.email.slice(0, 1).toUpperCase()}</txt>
      {:else}
        <sfsymbol name="person.crop.circle" size={26} color={catalogColors().foreground} />
      {/if}
    </zstack>
  </btn>
{/snippet}

<ModeWatcher />
<QueryClientProvider client={queryClient}>
{#if api && user && (editingTaste || !Array.isArray(user.user_metadata?.mellya_artists))}
  {#key user.id}<ArtistWelcome {api} initial={artists(user.user_metadata?.mellya_artists)} editing={editingTaste}
    oncancel={() => editingTaste = false} ondone={(updated) => {
      if (user?.id !== updated.id) return;
      user = updated; editingTaste = false; selection = "explore";
    }} />{/key}
{:else}
<vstack spacing={0} background={expanded || !env.liquidGlass ? playerSurface : catalogColors().page} maxwidth="infinity" maxheight="infinity">
<vstack spacing={0} background={catalogColors().page} clipshape={{ bottomLeading: expanded || !env.liquidGlass ? 30 : 0, bottomTrailing: expanded || !env.liquidGlass ? 30 : 0 }}
  maxheight={expanded ? Math.min(76, env.viewportHeight * 0.085) : env.viewportHeight || "infinity"} maxwidth="infinity"
  hittestable={!expanded} a11yhidden={expanded}>
<tabview bind:selection minimize="onScrollDown" tint={catalogColors().foreground} opacity={expanded ? 0 : 1} background={catalogColors().page}>
  <tab title="Home" symbol="house" value="explore">
    {#if !customCatalogServer || (api && user)}
      {#key userId ?? "direct"}
        <Explore {api} {userId} {avatar} favorites={artists(user?.user_metadata?.mellya_artists)} bind:path onsearch={() => (selection = "search")} onplay={play} />
      {/key}
    {:else}
      <navstack>
        <screen title="Home" navbarvisibility="hidden">
          <vstack alignment="leading" spacing={16} padding={{ horizontal: 20, top: 12 }}
            maxwidth="infinity" maxheight="infinity" framealignment="topLeading" background={catalogColors().page}>
            <hstack maxwidth="infinity">
              <txt font="largeTitle" fontname={displayFont} size={42} tracking={-1.3} a11ytraits="header">Home</txt>
              <spacer />{@render avatar()}
            </hstack>
            {#if !ready}
              <progressview>Restoring session</progressview>
            {/if}
            {#if ready}
              {#if !api}
                <txt color="secondary">{connectionError || "Supabase is not configured in this build."}</txt>
              {:else}
                <txt color="secondary">Sign in to browse moods, genres, new releases, and trending songs.</txt>
                <btn variant="borderless" minheight={44} onclick={() => {
                  returnToExplore = true;
                   selection = "likes";
                }}>Sign in</btn>
              {/if}
            {/if}
          </vstack>
        </screen>
      </navstack>
    {/if}
  </tab>
  {#if !customCatalogServer || (api && user)}
    <tab title="Explore" symbol="safari" value="catalog">
      {#key userId}<Explore {api} catalog activeTab={selection === "catalog"} onplay={play} />{/key}
    </tab>
    <tab title="Search" symbol="magnifyingglass" value="search" role="search">
      {#key userId}
        <SearchSheet {api} onplay={play} onclose={() => (selection = "explore")} onopen={(item) => {
          selection = "explore";
          path = [...path, item];
        }} />
      {/key}
    </tab>
  {/if}
  <tab title="Liked" symbol="heart" value="likes">
    {#key userId}<Collection collection="likes" {api} {user} {ready} {connectionError} onplayer={openPlayer} ontaste={() => editingTaste = true} />{/key}
  </tab>
  <tab title="History" symbol="clock" value="history">
    {#key userId}<Collection collection="history" {api} {user} {ready} {connectionError} {historyError} onplayer={openPlayer} />{/key}
  </tab>
  {#if env.liquidGlass && !expanded}
    <bottomaccessory onplacementchange={(placement) => (inline = placement === "inline")}>
      <MiniPlayer glass {inline} onplayer={openPlayer} ondrag={dragHandle} />
    </bottomaccessory>
  {/if}
</tabview>
</vstack>
{#if expanded || !env.liquidGlass}
<vstack spacing={0} colorscheme="dark" tint="white" background={playerSurface}
  maxwidth="infinity" maxheight={expanded ? "infinity" : undefined} framealignment="top">
  <btn variant="plain" maxwidth="infinity" height={expanded ? 44 : 24}
    onclick={() => setExpanded(!expanded)} ondrag={dragHandle}
    a11ylabel={expanded ? "Close player" : "Expand player"}>
    <zstack maxwidth="infinity" height={expanded ? 44 : 24}>
      <rectangle fill="#767574" width={24} height={3} radius={1.5} a11yhidden />
    </zstack>
  </btn>
{#if expanded}
  <NowPlaying {api} {userId} />
{:else}
  <MiniPlayer onplayer={openPlayer} ondrag={dragHandle} />
{/if}
</vstack>
{/if}
</vstack>
{/if}
{#if settings}
  <sheet onpresentedchange={(open) => settings = open} detents={["large"]} dragindicator="visible">
    <Settings {api} {user} onclose={() => settings = false} />
  </sheet>
{/if}
</QueryClientProvider>
