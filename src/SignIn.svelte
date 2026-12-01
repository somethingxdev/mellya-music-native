<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import { catalogColors, displayFont } from "./catalog/style";
  import { env } from "@sveltenative/swiftui/env";

  let { api }: { api: SupabaseClient } = $props();
  let email = $state(""), password = $state(""), problem = $state(""), busy = $state(false);
  const colors = $derived(catalogColors());
  let mode = $state<"login" | "signup" | "reset">("login");
  let notice = $state("");
  const title = $derived(mode === "login" ? "Sign in" : mode === "signup" ? "Create account" : "Reset password");
  function change(next: typeof mode) { mode = next; password = ""; problem = ""; notice = ""; }
  async function signIn() {
    if (busy) return;
    if (!email.trim() || (mode !== "reset" && !password)) {
      problem = !email.trim() ? "Enter your email address." : "Enter your password.";
      return;
    }
    busy = true;
    problem = "";
    try {
      const credentials = { email: email.trim(), password };
      if (mode === "reset") {
        const { error } = await api.auth.resetPasswordForEmail(credentials.email);
        if (error) throw error;
        change("login"); notice = "If that account exists, check your email for a password reset link.";
      } else if (mode === "signup") {
        const { data, error } = await api.auth.signUp(credentials);
        if (error) throw error;
        if (!data.session) { change("login"); notice = "Check your email to confirm your account, then sign in."; }
      } else {
        const { error } = await api.auth.signInWithPassword(credentials);
        if (error) throw error;
      }
    } catch (e) { problem = e instanceof Error ? e.message : "Could not sign in. Try again."; }
    finally { busy = false; }
  }
</script>

<zstack maxwidth="infinity" maxheight="infinity" background={colors.page} clipped>
  <scrollview indicators={false} maxheight="infinity" maxwidth="infinity">
  <vstack spacing={26} minheight={Math.max(0, env.viewportHeight - env.safeAreaInsets.top - env.safeAreaInsets.bottom)}
    maxwidth="infinity" framealignment="center" padding={{ horizontal: 24, top: 20, bottom: 96 }}>
    <imageview matchedid="brand" name="MellyaLogo" fit="fit" renderingmode="template" color={colors.foreground} width={156} height={52} label="Mellya" />
  <vstack alignment="leading" spacing={16} maxwidth={358} framealignment="leading">
     <txt font="title" fontname={displayFont} size={29} tracking={-0.7} a11ytraits="header">{title}</txt>
    <vstack alignment="leading" spacing={4} maxwidth="infinity" framealignment="leading">
      <txt font="subheadline" weight="semibold">Email address</txt>
      <textfield placeholder="you@example.com" a11ylabel="Email address" contenttype="email" keyboard="email" autocapitalize="never" autocorrect={false} bind:value={email} padding={{ horizontal: 12, vertical: 9 }} minheight={44} radius={10} background={colors.card} maxwidth="infinity" />
    </vstack>
    {#if mode !== "reset"}<vstack alignment="leading" spacing={4} maxwidth="infinity" framealignment="leading">
      <hstack maxwidth="infinity" alignment="center"><txt font="subheadline" weight="semibold">Password</txt><spacer />
        {#if mode === "login"}<btn variant="plain" disabled={busy} onclick={() => change("reset")}>Forgot password?</btn>{/if}
      </hstack>
      <securefield placeholder="Password" a11ylabel="Password" contenttype="password" submitlabel="go" bind:value={password} padding={{ horizontal: 12, vertical: 9 }} minheight={44} radius={10} background={colors.card} maxwidth="infinity" onsubmit={signIn} />
    </vstack>{/if}
    {#if notice}<txt font="subheadline">{notice}</txt>{/if}
    {#if problem}<txt color="red">{problem}</txt>{/if}
    <btn testid="auth-submit" variant="plain" maxwidth="infinity" disabled={busy} onclick={signIn}>
      <zstack maxwidth="infinity" minheight={44} background={colors.foreground} radius={10}>
        <txt font="subheadline" weight="semibold" color={colors.page}>{busy ? "Please wait…" : mode === "reset" ? "Send reset link" : title}</txt>
      </zstack>
    </btn>
    <hstack spacing={6} alignment="center" maxwidth="infinity" framealignment="center">
      {#if mode === "login"}<txt color={colors.caption}>New here?</txt>{/if}
      <btn variant="plain" disabled={busy} onclick={() => change(mode === "login" ? "signup" : "login")}>
        <zstack minheight={44}><txt font="body" weight="semibold">{mode === "login" ? "Create an account" : "Back to sign in"}</txt></zstack>
      </btn>
    </hstack>
  </vstack>
  </vstack>
</scrollview>
</zstack>
