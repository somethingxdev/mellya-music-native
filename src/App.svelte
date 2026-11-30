<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import Explore from "./Explore.svelte";
  import Collection from "./Collection.svelte";
  import NowPlaying from "./NowPlaying.svelte";
  import { connectPlaybackBridge, customCatalogServer } from "./lib/catalog";
  import { connectLibrary, recordListen } from "./lib/library";
  import { playback, player } from "./lib/player.svelte";
  import { queryClient } from "./lib/queries";
  import { displayFont, catalogColors } from "./catalog/style";

  let selection = $state<string | number>("explore");
  let playerSheetOpen = $state(false);
  let api = $state.raw<SupabaseClient | null>(null);
  let user = $state.raw<User | null>(null);
  let ready = $state(false);
  let connectionError = $state("");
  let returnToExplore = false;
  let historyError = $state("");

  onMount(() => player.connect());

  onMount(() => {
    try {
      api = connectLibrary();
      if (api) {
        const { data } = api.auth.onAuthStateChange((_event, session) => {
          if (user && user.id !== session?.user.id) {
            void player.command(() => playback.clear());
            for (const table of ["likes", "history", "likedTrack"]) {
              queryClient.removeQueries({ queryKey: [table, user.id] });
            }
            historyError = "";
            playerSheetOpen = false;
          }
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

<QueryClientProvider client={queryClient}>
<tabview bind:selection tint={catalogColors().accent} background={catalogColors().page}>
  <tab title="Home" symbol="house" value="explore">
    {#if !customCatalogServer || (api && user)}
      {#key userId ?? "direct"}
        <Explore {api} onplayer={() => (playerSheetOpen = true)} />
      {/key}
    {:else}
      <navstack>
        <screen title="Home" navbarvisibility="hidden">
          <vstack alignment="leading" spacing={16} padding={{ horizontal: 20, top: 12 }}
            maxwidth="infinity" maxheight="infinity" framealignment="topLeading" background={catalogColors().page}>
            <txt font="largeTitle" fontname={displayFont} size={42} tracking={-1.3} a11ytraits="header">Home</txt>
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
  <tab title="Liked" symbol="heart" value="likes">
    {#key userId}<Collection collection="likes" {api} {user} {ready} {connectionError} onplayer={() => (playerSheetOpen = true)} />{/key}
  </tab>
  <tab title="History" symbol="clock" value="history">
    {#key userId}<Collection collection="history" {api} {user} {ready} {connectionError} {historyError} onplayer={() => (playerSheetOpen = true)} />{/key}
  </tab>
</tabview>

<sheet
  bind:presented={playerSheetOpen}
  detents={["large"]}
  dragindicator="visible"
  presentationbackground={catalogColors().page}
>
  <NowPlaying {api} {userId} onclose={() => (playerSheetOpen = false)} />
</sheet>
</QueryClientProvider>
