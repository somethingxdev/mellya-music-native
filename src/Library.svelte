<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  import { onMount } from "svelte";
  import { connectLibrary, recentLikes, type LikedTrack } from "./lib/library";

  let api = $state.raw<SupabaseClient | null>(null);
  let user = $state.raw<User | null>(null);
  let ready = $state(false);
  let busy = $state(false);
  let loading = $state(false);
  let email = $state("");
  let password = $state("");
  let problem = $state("");
  let likesError = $state("");
  let likes = $state.raw<LikedTrack[]>([]);
  let refresh = $state(0);
  const userId = $derived(user?.id);

  onMount(() => {
    try {
      const client = connectLibrary();
      api = client;
      if (!client) {
        ready = true;
        return;
      }
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        user = session?.user ?? null;
        ready = true;
      });
      return () => data.subscription.unsubscribe();
    } catch (error) {
      problem = message(error);
      ready = true;
    }
  });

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

  function message(error: unknown) {
    return error instanceof Error ? error.message : "Could not reach Mellya.";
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

<navstack>
  <screen title="Library">
    <list>
      {#if !ready}
        <progressview>Restoring session</progressview>
      {:else if !api}
        <txt color="secondary">{problem || "Supabase is not configured in this build."}</txt>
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
        <sectionview header="Recent likes">
          {#if loading}
            <progressview>Loading your likes</progressview>
          {:else if likesError}
            <txt color="red">{likesError}</txt>
            <btn onclick={() => (refresh += 1)}>Retry</btn>
          {:else}
            {#each likes as track (track.track_id)}
              <vstack alignment="leading">
                <txt>{track.title}</txt>
                <txt font="caption" color="secondary">{track.artist}</txt>
              </vstack>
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
