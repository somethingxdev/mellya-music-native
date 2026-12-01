<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  import { untrack } from "svelte";
  import { createQuery } from "@tanstack/svelte-query";
  import { env } from "@sveltenative/swiftui/env";
  import { searchArtist, type CatalogItem } from "./lib/catalog";
  import { catalogPageQuery } from "./lib/queries";
  import { minArtists, seeds, similar } from "./lib/taste";
  import Cover from "./catalog/Cover.svelte";
  import { catalogColors, displayFont } from "./catalog/style";

  let { api, initial, editing, ondone, oncancel }: { api: SupabaseClient; initial: CatalogItem[]; editing: boolean; ondone: (user: User) => void; oncancel: () => void } = $props();
  let selected = $state.raw<CatalogItem[]>(untrack(() => initial));
  let bubbles = $state.raw<CatalogItem[]>(untrack(() => [...initial, ...seeds.filter(a => !initial.some(p => p.id === a.id))]));
  const focus = $derived(selected.at(-1));
  const page = createQuery(() => ({ ...catalogPageQuery(api, focus ?? seeds[0]), enabled: !!focus }));
  const related = $derived(focus ? similar(focus, page.data?.sections.flatMap(s => s.items) ?? [], selected) : []);
  $effect(() => {
    if (!focus || !related.length) return;
    const pool = untrack(() => bubbles);
    const at = pool.findIndex(a => a.id === focus?.id);
    if (at < 0) return;
    const before = pool.slice(0, at + 1);
    const nearby = related.filter(a => !before.some(p => p.id === a.id));
    bubbles = [...before, ...nearby, ...pool.slice(at + 1).filter(a => !nearby.some(p => p.id === a.id))];
  });
  let busy = $state(false);
  let error = $state("");
  const colors = $derived(catalogColors());
  let input = $state("");
  let term = $state("");
  const search = createQuery(() => ({ queryKey: ["searchArtist", term], enabled: !!term,
    queryFn: async ({ signal }) => (await searchArtist(api, term, signal)) ?? null }));
  function submit() { term = input.trim().slice(0, 150); }
  function toggle(a: CatalogItem) {
    if (!bubbles.some(p => p.id === a.id)) bubbles = [a, ...bubbles];
    if (term && search.data?.id === a.id) { input = ""; term = ""; }
    selected = selected.some(p => p.id === a.id) ? selected.filter(p => p.id !== a.id) : [...selected, a];
  }
  async function save() {
    if (busy || selected.length < minArtists) return;
    busy = true;
    error = "";
    try {
      const { data, error: issue } = await api.auth.updateUser({ data: { mellya_artists:
        selected.map(({ id, title, thumbnail }) => ({ kind: "artist", id, title, thumbnail })) } });
      if (issue) throw issue;
      if (data.user) ondone(data.user);
    } catch (e) { error = e instanceof Error ? e.message : "Could not save your artists. Try again."; }
    finally { busy = false; }
  }
</script>

{#snippet tile(a: CatalogItem, chosen: boolean)}
  {@const size = 66 + (a.id.charCodeAt(a.id.length - 1) % 4) * 5}
  <btn variant="plain" disabled={busy || (!chosen && selected.length >= 12)} onclick={() => toggle(a)}
    a11ylabel={`${chosen ? "Remove" : "Choose"} ${a.title}`} a11ytraits={chosen ? "selected" : undefined}>
    <vstack spacing={3}>
      <zstack width={size + 6} height={size + 6} radius={(size + 6) / 2}
        border={chosen ? { color: colors.foreground, width: 2 } : undefined}>
        <Cover src={a.thumbnail} {size} radius={size / 2} bordered={false} symbol="person.fill" />
      </zstack>
      <txt font="caption" weight="semibold" lines={2}>{a.title}</txt>
    </vstack>
  </btn>
{/snippet}

<vstack background={colors.page} spacing={0} maxheight="infinity" maxwidth="infinity">
  <scrollview maxheight="infinity">
    <vstack alignment="leading" spacing={18} padding={24} maxwidth="infinity" framealignment="leading">
      <txt font="largeTitle" fontname={displayFont} a11ytraits="header">Choose your artists</txt>
      <txt font="subheadline" color={colors.caption}>Choose {minArtists}–12 artists you like to personalize your Home.</txt>
      <hstack spacing={8} maxwidth="infinity" padding={{ horizontal: 12 }} minheight={46} background={colors.card} radius={12}>
        <sfsymbol name="magnifyingglass" size={16} color={colors.caption} a11yhidden />
        <textfield placeholder="Find an artist" a11ylabel="Find an artist" bind:value={input} submitlabel="search" onsubmit={submit} maxwidth="infinity" />
        {#if input.trim()}<btn variant="plain" minheight={44} onclick={submit}>Search</btn>{/if}
      </hstack>
      {#if term && input.trim() === term}
        {#if search.isFetching}<progressview />
        {:else if search.isError}<btn onclick={() => search.refetch()}>Retry search</btn>
        {:else if search.data}{@render tile(search.data, selected.some(p => p.id === search.data?.id))}
        {:else}<txt color={colors.caption}>No match for “{term}”.</txt>{/if}
      {/if}
       <lazyvgrid columns={env.fontScale > 1.4 ? 2 : 3} spacing={5}>
         {#each bubbles as a (a.id)}
          {@render tile(a, selected.some(p => p.id === a.id))}
        {/each}
      </lazyvgrid>
      {#if focus && page.isError}
        <btn onclick={() => page.refetch()}>Retry suggestions</btn>
      {/if}
    </vstack>
  </scrollview>
  <vstack spacing={4} padding={12}>
    {#if error}<txt color="red">{error}</txt>{/if}
    <btn variant="plain" maxwidth="infinity" disabled={selected.length < minArtists || busy} onclick={save}>
      <zstack maxwidth="infinity" minheight={46} radius={12} background={selected.length < minArtists ? colors.card : colors.foreground}>
        <txt font="headline" color={selected.length < minArtists ? colors.foreground : colors.page}>{busy ? "Saving…" : `Continue · ${selected.length} selected`}</txt>
      </zstack>
    </btn>
    {#if editing}<btn variant="plain" minheight={44} disabled={busy} onclick={oncancel}>Cancel</btn>{/if}
  </vstack>
</vstack>
