<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  import { createInfiniteQuery } from "@tanstack/svelte-query";
  import { canPlayTrack, type Track } from "./lib/catalog";
  import { libraryPage, pageSize, type Collection } from "./lib/library";
  import { player } from "./lib/player.svelte";
  import Cover from "./catalog/Cover.svelte";
  import { catalogColors } from "./catalog/style";

  let { collection, api, user, ready, connectionError, historyError, onplayer }: {
    collection: Collection; api: SupabaseClient | null; user: User | null; ready: boolean;
    connectionError: string; historyError?: string; onplayer: () => void;
  } = $props();
  const history = $derived(collection === "history");
  const title = $derived(history ? "History" : "Liked");
  const pages = createInfiniteQuery(() => {
    const client = api, id = user?.id, table = collection;
    return {
      queryKey: [table, id], enabled: !!client && !!id, initialPageParam: 0,
      queryFn: ({ pageParam, signal }) => libraryPage(client!, id!, table, pageParam, signal),
      getNextPageParam: (last, _pages, page) => last.length === pageSize ? page + 1 : undefined,
    };
  });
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
    <list onrefresh={user ? async () => { await pages.refetch(); } : undefined}>
      {#if !ready}
        <progressview>Restoring session</progressview>
      {:else if !api}
        <txt color="secondary">{connectionError || "Mellya accounts are not configured in this build."}</txt>
      {:else if !user}
        <sectionview header="Mellya account">
          <txt color="secondary">{history ? "Sign in to see your listening history across devices." : "Sign in to see your liked tracks."}</txt>
          <textfield placeholder="Email" contenttype="email" keyboard="email" autocapitalize="never" autocorrect={false} bind:value={email} />
          <securefield placeholder="Password" contenttype="password" submitlabel="go" bind:value={password} onsubmit={() => { if (email.trim() && password) void account(); }} />
          <btn disabled={busy || !email.trim() || !password} onclick={account}>{busy ? "Signing in…" : "Sign in"}</btn>
        </sectionview>
      {:else}
        {#if historyError}<txt color="red">{historyError}</txt>{/if}
        {#if player.error}<txt color="red">{player.error}</txt>{/if}
        {#if pages.isPaused && !entries.length}
          <txt color="secondary">Reconnect to load your tracks.</txt>
        {:else if pages.isPending}
          <progressview>Loading {title.toLowerCase()}…</progressview>
        {/if}
        {#each entries as entry (entry.key)}
          <btn variant="plain" disabled={!canPlayTrack(entry.track)} onclick={() => play(entry.track)}>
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
            <btn disabled={busy} onclick={account}>Sign out</btn>
          </sectionview>
        {/if}
      {/if}
      {#if problem}<txt color="red">{problem}</txt>{/if}
    </list>
  </screen>
</navstack>
