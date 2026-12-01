<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  import { setMode, userPrefersMode } from "@sveltenative/swiftui/mode-watcher";
  let { api, user, onclose }: { api: SupabaseClient | null; user: User | null; onclose: () => void } = $props();
  const modes = ["system", "light", "dark"] as const;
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
  <screen title="Settings">
    <toolbar placement="trailing"><btn onclick={onclose}>Done</btn></toolbar>
    <list>
      <sectionview header="Appearance">
        {#each modes as mode (mode)}
          <btn variant="plain" onclick={() => setMode(mode)} a11ytraits={userPrefersMode.current === mode ? "selected" : undefined}>
            <hstack maxwidth="infinity" minheight={44}>
              <txt>{mode === "system" ? "System" : mode === "light" ? "Light" : "Dark"}</txt>
              <spacer />
              {#if userPrefersMode.current === mode}<sfsymbol name="checkmark" a11yhidden />{/if}
            </hstack>
          </btn>
        {/each}
      </sectionview>
      {#if user}
        <sectionview header="Account">
          {#if user.email}<txt color="secondary">{user.email}</txt>{/if}
          <btn role="destructive" disabled={busy} onclick={signOut}>{busy ? "Signing out…" : "Sign out"}</btn>
          {#if problem}<txt color="red">{problem}</txt>{/if}
        </sectionview>
      {/if}
    </list>
  </screen>
</navstack>
