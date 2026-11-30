<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  import {
    catalogConfigured,
    searchTracks,
    playCatalogTrack,
    type Track,
  } from "./lib/catalog";
  import { recentLikes, type LibraryTrack } from "./lib/library";

  let {
    api,
    user,
    ready,
    connectionError,
    onplay,
  }: {
    api: SupabaseClient | null;
    user: User | null;
    ready: boolean;
    connectionError: string;
    onplay: () => void;
  } = $props();

  let busy = $state(false);
  let loading = $state(false);
  let email = $state("");
  let password = $state("");
  let problem = $state("");
  let likesError = $state("");
  let likes = $state.raw<LibraryTrack[]>([]);
  let refresh = $state(0);
  const userId = $derived(user?.id);
  const likedQueue = $derived(likes.map((track) => ({ ...track, id: track.track_id })));
  let query = $state("");
  let searchedFor = $state("");
  let results = $state.raw<Track[]>([]);
  let searching = $state(false);
  let searchError = $state("");
  let opening = $state.raw<Track>();
  let playError = $state("");
  let searchRequest: AbortController | undefined;
  let playRequest: AbortController | undefined;

  $effect(() => {
    const client = api;
    void refresh;
    likes = [];
    likesError = "";
    loading = !!client && !!userId;
    if (!client || !userId) return;
    const controller = new AbortController();
    void recentLikes(client, controller.signal).then(
      (tracks) => {
        if (controller.signal.aborted) return;
        likes = tracks;
        loading = false;
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        likesError = message(error);
        loading = false;
      },
    );
    return () => controller.abort();
  });

  $effect(() => {
    void userId;
    return resetCatalog;
  });

  function message(error: unknown) {
    return error instanceof Error ? error.message : "Could not reach Mellya.";
  }

  function resetCatalog() {
    searchRequest?.abort();
    playRequest?.abort();
    query = "";
    searchedFor = "";
    results = [];
    searching = false;
    searchError = "";
    opening = undefined;
    playError = "";
  }

  async function refreshLikes(signal: AbortSignal) {
    if (!api || !userId) return;
    likesError = "";
    try {
      const tracks = await recentLikes(api, signal);
      if (!signal.aborted) likes = tracks;
    } catch (error) {
      if (!signal.aborted) likesError = message(error);
    }
  }

  async function search() {
    const input = query.trim();
    if (
      !api ||
      !user ||
      busy ||
      !input ||
      input.length > 150 ||
      !catalogConfigured
    )
      return;
    if (searching && input === searchedFor) return;
    searchRequest?.abort();
    const controller = new AbortController();
    searchRequest = controller;
    searchedFor = input;
    searching = true;
    searchError = "";
    results = [];
    try {
      const tracks = await searchTracks(api, input, controller.signal);
      if (!controller.signal.aborted) results = tracks;
    } catch (error) {
      if (!controller.signal.aborted) searchError = message(error);
    } finally {
      if (searchRequest === controller) searching = false;
    }
  }

  async function play(track: Track, queue?: Track[]) {
    if (!api || !user || busy || !catalogConfigured) return;
    playRequest?.abort();
    const controller = new AbortController();
    playRequest = controller;
    opening = track;
    playError = "";
    try {
      await playCatalogTrack(api, track, controller.signal, queue);
      if (!controller.signal.aborted) onplay();
    } catch (error) {
      if (!controller.signal.aborted) playError = message(error);
    } finally {
      if (playRequest === controller) opening = undefined;
    }
  }

  async function signIn() {
    if (!api || busy || !email.trim() || !password) return;
    busy = true;
    problem = "";
    try {
      const { error } = await api.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
    } catch (error) {
      problem = message(error);
    } finally {
      password = "";
      busy = false;
    }
  }

  async function signOut() {
    if (!api || busy) return;
    resetCatalog();
    busy = true;
    problem = "";
    try {
      const { error } = await api.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch (error) {
      problem = message(error);
    } finally {
      busy = false;
    }
  }
</script>

{#snippet trackLabel(track: Track)}
  <vstack alignment="leading">
    <txt>{track.title}</txt>
    {#if track.artist}<txt font="caption" color="secondary">
        {track.artist}
      </txt>{/if}
  </vstack>
{/snippet}

<navstack>
  <screen title="Library">
    <list onrefresh={user ? refreshLikes : undefined}>
      {#if !ready}
        <progressview>Restoring session</progressview>
      {:else if !api}
        <txt color="secondary">
          {connectionError || "Supabase is not configured in this build."}
        </txt>
      {:else if !user}
        <sectionview header="Mellya account">
          <textfield
            placeholder="Email"
            contenttype="email"
            keyboard="email"
            autocapitalize="never"
            autocorrect={false}
            bind:value={email}
          />
          <securefield
            placeholder="Password"
            contenttype="password"
            submitlabel="go"
            bind:value={password}
            onsubmit={signIn}
          />
          {#if problem}<txt color="red">{problem}</txt>{/if}
          <btn disabled={busy || !email.trim() || !password} onclick={signIn}>
            {busy ? "Signing in…" : "Sign in"}
          </btn>
        </sectionview>
      {:else}
        <sectionview header="Search music">
          {#if catalogConfigured}
            <textfield
              placeholder="Song or artist"
              autocorrect={false}
              submitlabel="search"
              bind:value={query}
              onsubmit={search}
            />
            <btn
              disabled={busy ||
                !query.trim() ||
                query.trim().length > 150 ||
                (searching && query.trim() === searchedFor)}
              onclick={search}
            >
              Search
            </btn>
            {#if query.trim().length > 150}
              <txt color="secondary">Use 150 characters or fewer.</txt>
            {/if}
            {#if searching}
              <progressview>Searching for {searchedFor}…</progressview>
            {:else if searchError}
              <txt color="red">{searchError}</txt>
            {:else if searchedFor}
              {#each results as track (track.id)}
                <btn disabled={busy} onclick={() => play(track, results)}>
                  {@render trackLabel(track)}
                </btn>
              {:else}
                <txt color="secondary">
                  No tracks found for “{searchedFor}”.
                </txt>
              {/each}
            {/if}
          {:else}
            <txt color="secondary">
              The music catalog is not configured in this build.
            </txt>
          {/if}
        </sectionview>
        {#if opening || playError}
          <sectionview header="Playback">
            {#if opening}
              <progressview>Opening {opening.title}…</progressview>
            {:else}
              <txt color="red">{playError}</txt>
            {/if}
          </sectionview>
        {/if}
        <sectionview header="Recent likes">
          {#if loading}
            <progressview>Loading your likes</progressview>
          {:else if likesError}
            <txt color="red">{likesError}</txt>
            <btn onclick={() => (refresh += 1)}>Retry</btn>
          {:else}
            {#each likedQueue as song (song.id)}
              {#if catalogConfigured}
                <btn disabled={busy} onclick={() => play(song, likedQueue)}>
                  {@render trackLabel(song)}
                </btn>
              {:else}
                {@render trackLabel(song)}
              {/if}
            {:else}
              <txt color="secondary">No liked tracks yet.</txt>
            {/each}
          {/if}
        </sectionview>
        <sectionview header="Account">
          {#if user.email}<txt color="secondary">{user.email}</txt>{/if}
          {#if problem}<txt color="red">{problem}</txt>{/if}
          <btn disabled={busy} onclick={signOut}>Sign out</btn>
        </sectionview>
      {/if}
    </list>
  </screen>
</navstack>
