<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import Explore from "./Explore.svelte";
  import Library from "./Library.svelte";
  import NowPlaying from "./NowPlaying.svelte";
  import Player from "./Player.svelte";
  import { connectPlaybackBridge, customCatalogServer } from "./lib/catalog";
  import { connectLibrary } from "./lib/library";
  import { queryClient } from "./lib/queries";
  import { displayFont, catalogColors } from "./catalog/style";

  let selection = $state<string | number>("explore");
  let playerSheetOpen = $state(false);
  let api = $state.raw<SupabaseClient | null>(null);
  let user = $state.raw<User | null>(null);
  let ready = $state(false);
  let connectionError = $state("");
  let returnToExplore = false;

  onMount(() => {
    try {
      api = connectLibrary();
      if (api) {
        const { data } = api.auth.onAuthStateChange((_event, session) => {
          user = session?.user ?? null;
          ready = true;
          if (user && returnToExplore) {
            returnToExplore = false;
            if (selection === "library") selection = "explore";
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
    if (customCatalogServer && (!api || !userId)) return;
    return connectPlaybackBridge(api);
  });
</script>

<QueryClientProvider client={queryClient}>
<tabview bind:selection tint="primary">
  <tab title="Explore" symbol="safari" value="explore">
    {#if !customCatalogServer || (api && user)}
      {#key userId ?? "direct"}
        <Explore {api} onplayer={() => (playerSheetOpen = true)} />
      {/key}
    {:else}
      <navstack>
        <screen title="Explore" navbarvisibility="hidden">
          <vstack alignment="leading" spacing={16} padding={{ horizontal: 16, top: 24 }}
            maxwidth="infinity" maxheight="infinity" framealignment="topLeading" background={catalogColors().page}>
            {#if !ready}
              <rectangle fill="primary" width={72} height={2} a11ylabel="Restoring session" />
            {/if}
            <txt font="largeTitle" fontname={displayFont} size={36} tracking={-0.9} a11ytraits="header">Explore</txt>
            {#if ready}
              {#if !api}
                <txt color="secondary">{connectionError || "Supabase is not configured in this build."}</txt>
              {:else}
                <txt color="secondary">Sign in to browse moods, genres, new releases, and trending songs.</txt>
                <btn variant="prominent" bordershape={8} minheight={44} onclick={() => {
                  returnToExplore = true;
                  selection = "library";
                }}>Sign in</btn>
              {/if}
            {/if}
          </vstack>
        </screen>
      </navstack>
    {/if}
  </tab>
  <tab title="Library" symbol="music.note.list" value="library">
    <Library {api} {user} {ready} {connectionError} onplay={() => (playerSheetOpen = true)} />
  </tab>
  <tab title="Player" symbol="play.circle" value="player"><Player /></tab>
</tabview>

<sheet
  bind:presented={playerSheetOpen}
  detents={["large"]}
  dragindicator="visible"
  cornerradius={28}
>
  <NowPlaying onclose={() => (playerSheetOpen = false)} />
</sheet>
</QueryClientProvider>
