<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  import { createInfiniteQuery } from "@tanstack/svelte-query";
  import { canPlayTrack, type Track } from "./lib/catalog";
  import type { Collection } from "./lib/library";
  import { libraryPageOptions } from "./lib/queries";
  import { player } from "./lib/player.svelte";
  import Cover from "./catalog/Cover.svelte";
  import ScreenSpinner from "./ScreenSpinner.svelte";
  import QueueMenu from "./catalog/QueueMenu.svelte";
  import { catalogColors, displayFont } from "./catalog/style";
  import picks from "./catalog/artist-picks.json";

  let { collection, api, user, ready, connectionError, historyError, onplayer, ontaste }: {
    ontaste?: () => void;
    collection: Collection; api: SupabaseClient | null; user: User | null; ready: boolean;
    connectionError: string; historyError?: string; onplayer: () => void;
  } = $props();
  const history = $derived(collection === "history");
  const title = $derived(history ? "History" : "Liked");
  const pages = createInfiniteQuery(() => libraryPageOptions(api, user?.id, collection));
  // A new listen or like can shift an offset page between requests.
  const entries = $derived([...new Map(pages.data?.pages.flat().map((entry) => [entry.key, entry])).values()]);
  let email = $state("");
  let password = $state("");
  let busy = $state(false);
  let problem = $state("");

  async function account() {
    if (!api || busy) return;
    busy = true;
    problem = "";
    try {
      const { error } = user ? await api.auth.signOut({ scope: "local" })
        : await api.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
    } catch (error) {
      problem = error instanceof Error ? error.message : "Could not reach your account.";
    } finally {
      password = "";
      busy = false;
    }
  }

  async function play(track: Track) {
    if (await player.select(api, track, entries.map((entry) => entry.track))) onplayer();
  }
</script>

<navstack>
  <screen {title} navbarbackground={catalogColors().page}>
    <toolbar placement="trailing">
      <btn variant="plain" width={44} height={44} onclick={onplayer} a11ylabel="Open player">
        <sfsymbol name="waveform" size={20} a11yhidden />
      </btn>
    </toolbar>
    {#if ready && api && !user}
      <scrollview indicators={false} maxheight="infinity" background={catalogColors().page}>
        <vstack alignment="leading" spacing={18} padding={24} maxwidth="infinity" framealignment="leading">
          <hstack spacing={-10} a11yhidden>
            {#each picks.slice(0, 3) as pick (pick.artist.id)}
              <Cover src={pick.artist.thumbnail} size={60} radius={30} symbol="person.fill" />
            {/each}
          </hstack>
          <txt font="caption" tracking={2} weight="bold" color={catalogColors().accent}>MELLYA MUSIC</txt>
          <txt font="largeTitle" fontname={displayFont} a11ytraits="header">Welcome back.</txt>
          <txt font="body" color={catalogColors().caption}>Sign in to keep your favorite artists, tracks and listening history together.</txt>
          <vstack alignment="leading" spacing={8} maxwidth="infinity">
            <txt font="caption" weight="semibold">Email address</txt>
            <textfield placeholder="you@example.com" a11ylabel="Email address" contenttype="email" keyboard="email" autocapitalize="never" autocorrect={false} bind:value={email} padding={12} radius={12} background={catalogColors().card} />
            <txt font="caption" weight="semibold">Password</txt>
            <securefield placeholder="Password" contenttype="password" submitlabel="go" bind:value={password} padding={12} radius={12} background={catalogColors().card} onsubmit={() => { if (email.trim() && password) void account(); }} />
          </vstack>
          {#if problem}<txt color="red">{problem}</txt>{/if}
          <btn variant="prominent" tint={catalogColors().accent} maxwidth="infinity" minheight={48} disabled={busy || !email.trim() || !password} onclick={account}>{busy ? "Signing in…" : "Sign in"}</btn>
        </vstack>
      </scrollview>
    {:else if !ready || (api && user && pages.isLoading && !entries.length && !historyError && !player.error && !problem)}
      <ScreenSpinner />
    {:else}
    <list onrefresh={user ? async () => { await pages.refetch(); } : undefined}>
      {#if !api}
        <txt color="secondary">{connectionError || "Mellya accounts are not configured in this build."}</txt>
      {:else if user}
        {#if historyError}<txt color="red">{historyError}</txt>{/if}
        {#if player.error}<txt color="red">{player.error}</txt>{/if}
        {#if pages.isPaused && !entries.length}
          <txt color="secondary">Reconnect to load your tracks.</txt>
        {/if}
        {#each entries as entry (entry.key)}
          <hstack spacing={0}>
          <btn variant="plain" maxwidth="infinity" disabled={!canPlayTrack(entry.track)} onclick={() => play(entry.track)}>
            <hstack spacing={12} minheight={52} maxwidth="infinity">
              <Cover src={entry.track.thumbnail} size={44} />
              <vstack alignment="leading" spacing={2} maxwidth="infinity" framealignment="leading">
                <txt weight="semibold" lines={2}>{entry.track.title}</txt>
                {#if entry.track.artist}<txt font="caption" color="secondary">{entry.track.artist}</txt>{/if}
                {#if entry.playedAt}<txt font="caption" color="secondary">{new Date(entry.playedAt).toLocaleString()}</txt>{/if}
                {#if !canPlayTrack(entry.track)}<txt font="caption" color="secondary">Unavailable in this catalog</txt>{/if}
              </vstack>
              {#if player.opening === entry.track.id}<progressview controlsize="small" />{/if}
            </hstack>
          </btn>
          <QueueMenu track={entry.track} />
          </hstack>
        {/each}
        {#if pages.isSuccess && !entries.length}
          <txt color="secondary">{history ? "Listen to a track for 30 seconds to add it here." : "Tap the heart in Now Playing to save a track here."}</txt>
        {/if}
        {#if pages.isError}
          <txt color="red">{pages.error.message}</txt>
          <btn disabled={pages.isFetching} onclick={() => pages.isFetchNextPageError ? pages.fetchNextPage() : pages.refetch()}>Try again</btn>
        {:else if pages.hasNextPage}
          <btn disabled={pages.isFetching} onclick={() => pages.fetchNextPage()}>Show more</btn>
        {/if}
        {#if !history}
          <sectionview header="Account">
            {#if user.email}<txt color="secondary">{user.email}</txt>{/if}
            <btn onclick={ontaste}>Edit favorite artists</btn>
            <btn disabled={busy} onclick={account}>Sign out</btn>
          </sectionview>
        {/if}
      {/if}
      {#if problem}<txt color="red">{problem}</txt>{/if}
    </list>
    {/if}
  </screen>
</navstack>
