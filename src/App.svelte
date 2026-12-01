<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { withAnimation } from "@sveltenative/swiftui";
  import { env } from "@sveltenative/swiftui/env";
  import type { DragValue } from "@sveltenative/swiftui/elements";
  import Explore from "./Explore.svelte";
  import Settings from "./Settings.svelte";
  import ArtistWelcome from "./ArtistWelcome.svelte";
  import ScreenSpinner from "./ScreenSpinner.svelte";
  import { artists, minArtists } from "./lib/taste";
  import SignIn from "./SignIn.svelte";
  import Collection from "./Collection.svelte";
  import NowPlaying from "./NowPlaying.svelte";
  import MiniPlayer from "./MiniPlayer.svelte";
  import SearchPage from "./SearchPage.svelte";
  import { connectPlaybackBridge, customCatalogServer, type Track } from "./lib/catalog";
  import { connectLibrary, recordListen } from "./lib/library";
  import { playback, player } from "./lib/player.svelte";
  import { queryClient } from "./lib/queries";
  import { catalogColors, playerSurface } from "./catalog/style";

  let selection = $state<string | number>("explore");
  let expanded = $state(false);
  let editingTaste = $state(false);
  let settings = $state(false);
  let api = $state.raw<SupabaseClient | null>(null);
  let user = $state.raw<User | null>(null);
  let ready = $state(false);
  let connectionError = $state("");
  let historyError = $state("");

  function openPlayer() { expanded = true; }

  function dragHandle({ phase, translation }: DragValue) {
    if (phase === "ended" && translation.y <= -24 && -translation.y > Math.abs(translation.x)) openPlayer();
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
            expanded = false;
            selection = "explore";
            queryClient.removeQueries({ queryKey: ["searchTracks"] });
            queryClient.removeQueries({ queryKey: ["searchArtist"] });
          }
          const next = session?.user ?? null;
          if (ready && !user && next && !env.reduceMotion)
            withAnimation(() => { user = next; }, { type: "easeInOut", duration: 420 });
          else user = next;
          ready = true;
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
  const favorites = $derived(artists(user?.user_metadata?.mellya_artists));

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
    <zstack width={36} height={36} radius={18} background={catalogColors().card}>
      {#if user?.email}
        <txt font="headline" color={catalogColors().accent}>{user.email.slice(0, 1).toUpperCase()}</txt>
      {:else}
        <sfsymbol name="person.crop.circle" size={22} color={catalogColors().foreground} />
      {/if}
    </zstack>
  </btn>
{/snippet}

<QueryClientProvider client={queryClient}>
<vstack namespace spacing={0} maxwidth="infinity" maxheight="infinity">
{#if !ready}
  <ScreenSpinner />
{:else if !api}
  <txt padding={24}>{connectionError || "Mellya accounts are not configured in this build."}</txt>
{:else if !user}
  <SignIn {api} />
{:else if editingTaste || favorites.length < minArtists}
  <hstack maxwidth="infinity" padding={{ horizontal: 24, top: 8 }}><imageview matchedid="brand" name="MellyaLogo" fit="fit" renderingmode="template" color={catalogColors().foreground} width={96} height={32} label="Mellya" /><spacer /></hstack>
  {#key user.id}<ArtistWelcome {api} initial={favorites} editing={editingTaste}
    oncancel={() => editingTaste = false} ondone={(updated) => {
      if (user?.id !== updated.id) return;
      user = updated; editingTaste = false; selection = "explore";
    }} />{/key}
{:else}
<vstack spacing={0} background={!env.liquidGlass ? playerSurface : catalogColors().page} maxwidth="infinity" maxheight="infinity">
<tabview bind:selection minimize={player.current ? "never" : "onScrollDown"} tint={catalogColors().foreground} background={catalogColors().page}>
  <tab title="Home" symbol="house" value="explore">
      {#key userId}
        <Explore {api} {userId} {avatar} {favorites} onplay={play} />
      {/key}
  </tab>
    <tab title="Explore" symbol="safari" value="catalog">
      {#key userId}<Explore {api} catalog activeTab={selection === "catalog"} onplay={play} />{/key}
    </tab>
    <tab title="Search" symbol="magnifyingglass" value="search" role="search">
      {#key userId}
        <SearchPage {api} activeTab={selection === "search"} onplay={play} />
      {/key}
    </tab>
  <tab title="Liked" symbol="heart" value="likes">
    {#key userId}<Collection collection="likes" {api} {user} {ready} {connectionError} onplayer={openPlayer} ontaste={() => editingTaste = true} />{/key}
  </tab>
  <tab title="History" symbol="clock" value="history">
    {#key userId}<Collection collection="history" {api} {user} {ready} {connectionError} {historyError} onplayer={openPlayer} />{/key}
  </tab>
  {#if env.liquidGlass && player.current}
    <bottomaccessory>
      <MiniPlayer glass track={player.current} {api} {userId} onplayer={openPlayer} ondrag={dragHandle} />
    </bottomaccessory>
  {/if}
</tabview>
{#if !env.liquidGlass && player.current}
  <vstack spacing={0} colorscheme="dark" tint="white" background={playerSurface}>
    <MiniPlayer track={player.current} {api} {userId} onplayer={openPlayer} ondrag={dragHandle} />
  </vstack>
{/if}
{#if !player.current && (player.error || player.state?.error)}
  <txt color="red" font="footnote">{player.error || player.state?.error}</txt>
{/if}
</vstack>
{#if expanded}
  <sheet detents={["large"]} dragindicator="visible" contentinteraction="scrolls"
    presentationbackground={playerSurface} colorscheme="dark" tint="white" onpresentedchange={(open) => expanded = open}>
    <vstack spacing={0} maxwidth="infinity" maxheight="infinity">
      <hstack maxwidth="infinity" padding={{ horizontal: 12 }}>
        <btn variant="plain" width={44} height={44} a11ylabel="Close player" onclick={() => expanded = false}>
          <sfsymbol name="chevron.down" size={18} color="white" a11yhidden />
        </btn>
        <spacer />
      </hstack>
      <NowPlaying {api} {userId} />
    </vstack>
  </sheet>
{/if}
{/if}
{#if settings}
  <sheet onpresentedchange={(open) => settings = open} detents={["medium", "large"]} dragindicator="visible">
    <Settings {api} {user} onclose={() => settings = false} />
  </sheet>
{/if}
</vstack>
</QueryClientProvider>
