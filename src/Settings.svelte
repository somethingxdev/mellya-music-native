<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  let { api, user, onclose }: { api: SupabaseClient | null; user: User | null; onclose: () => void } = $props();
  let busy = $state(false);
  let problem = $state("");
  async function signOut() {
    if (!api || !user || busy) return;
    busy = true;
    problem = "";
    try {
      const { error } = await api.auth.signOut({ scope: "local" });
      if (error) throw error;
      onclose();
    } catch (e) { problem = e instanceof Error ? e.message : "Could not sign out. Try again."; }
    finally { busy = false; }
  }
</script>

<navstack>
  <screen title="Account" titledisplaymode="inline">
    <toolbar placement="trailing"><btn onclick={onclose}>Done</btn></toolbar>
    <list>
      {#if user}
        <sectionview>
          {#if user.email}
            <vstack alignment="leading" spacing={4}>
              <txt font="caption" color="secondary">Signed in as</txt>
              <txt font="body">{user.email}</txt>
            </vstack>
          {/if}
          <btn role="destructive" disabled={busy} onclick={signOut}>{busy ? "Signing out…" : "Sign out"}</btn>
          {#if problem}<txt color="red">{problem}</txt>{/if}
        </sectionview>
      {/if}
    </list>
  </screen>
</navstack>
