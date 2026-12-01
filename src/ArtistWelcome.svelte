<script lang="ts">
  import type { SupabaseClient, User } from "@supabase/supabase-js";
  import { untrack } from "svelte";
  import { createQuery } from "@tanstack/svelte-query";
  import { env } from "@sveltenative/swiftui/env";
  import { searchArtist, type CatalogItem } from "./lib/catalog";
  import { catalogPageQuery } from "./lib/queries";
  import { seeds, similar } from "./lib/taste";
  import Cover from "./catalog/Cover.svelte";
  import { catalogColors, displayFont } from "./catalog/style";

  let { api, initial, editing, ondone, oncancel }: { api: SupabaseClient; initial: CatalogItem[]; editing: boolean; ondone: (user: User) => void; oncancel: () => void } = $props();
  let selected = $state.raw<CatalogItem[]>(untrack(() => initial));
  const focus = $derived(selected.at(-1));
  const page = createQuery(() => ({ ...catalogPageQuery(api, focus ?? seeds[0]), enabled: !!focus }));
  const related = $derived(focus ? similar(focus, page.data?.sections.flatMap(s => s.items) ?? [], selected) : []);
  let busy = $state(false);
  let error = $state("");
  const colors = $derived(catalogColors());
  let input = $state("");
  let term = $state("");
  const search = createQuery(() => ({ queryKey: ["searchArtist", term], enabled: !!term,
    queryFn: async ({ signal }) => (await searchArtist(api, term, signal)) ?? null }));
  function submit() { term = input.trim().slice(0, 150); }
  function toggle(a: CatalogItem) {
    selected = selected.some(p => p.id === a.id) ? selected.filter(p => p.id !== a.id) : [...selected, a];
  }
  async function save(skip = false) {
    if (busy) return;
    busy = true;
    error = "";
    try {
      const { data, error: issue } = await api.auth.updateUser({ data: { mellya_artists: skip ? [] :
        selected.map(({ id, title, thumbnail }) => ({ kind: "artist", id, title, thumbnail })) } });
      if (issue) throw issue;
      if (data.user) ondone(data.user);
    } catch (e) { error = e instanceof Error ? e.message : "Could not save your artists. Try again."; }
    finally { busy = false; }
  }
</script>

{#snippet tile(a: CatalogItem, chosen: boolean)}
  <btn variant="plain" disabled={busy || (!chosen && selected.length >= 12)} onclick={() => toggle(a)}
    a11ylabel={`${chosen ? "Remove" : "Choose"} ${a.title}`} a11ytraits={chosen ? "selected" : undefined}>
    <vstack spacing={6}>
      <zstack alignment="bottomTrailing">
        <Cover src={a.thumbnail} size={76} radius={38} symbol="person.fill" />
        {#if chosen}<sfsymbol name="checkmark.circle.fill" color={colors.accent} size={22} background={colors.page} radius={11} />{/if}
      </zstack>
      <txt font="caption" weight="semibold" lines={2}>{a.title}</txt>
    </vstack>
  </btn>
{/snippet}

<vstack background={colors.page} spacing={0} maxheight="infinity" maxwidth="infinity">
  <scrollview maxheight="infinity">
    <vstack alignment="leading" spacing={18} padding={24} maxwidth="infinity" framealignment="leading">
      <txt font="caption" weight="bold" tracking={2} color={colors.accent}>YOUR MELLYA</txt>
      <txt font="largeTitle" fontname={displayFont} a11ytraits="header">Who’s on repeat?</txt>
      <txt font="subheadline" color={colors.caption}>Pick up to 12 artists for your Home. Each pick uncovers more names.</txt>
      <hstack>
        <textfield placeholder="Find another artist" bind:value={input} submitlabel="search" onsubmit={submit} maxwidth="infinity" />
        <btn disabled={!input.trim()} onclick={submit}>Search</btn>
      </hstack>
      {#if term && input.trim() === term}
        {#if search.isFetching}<progressview />
        {:else if search.isError}<btn onclick={() => search.refetch()}>Retry search</btn>
        {:else if search.data}{@render tile(search.data, selected.some(p => p.id === search.data?.id))}
        {:else}<txt color={colors.caption}>No match for “{term}”.</txt>{/if}
      {/if}
      <lazyvgrid columns={env.fontScale > 1.4 ? 2 : 3} spacing={12}>
        {#each [...selected, ...seeds.filter(a => !selected.some(p => p.id === a.id) && !related.some(p => p.id === a.id))] as a (a.id)}
          {@render tile(a, selected.some(p => p.id === a.id))}
        {/each}
      </lazyvgrid>
      {#if focus}
        <txt font="title3" fontname={displayFont}>More like {focus.title}</txt>
        <lazyvgrid columns={env.fontScale > 1.4 ? 2 : 3} spacing={12}>
          {#each related as a (a.id)}{@render tile(a, false)}{/each}
        </lazyvgrid>
        {#if page.isFetching}<progressview controlsize="small" />{:else if page.isError}<btn onclick={() => page.refetch()}>Retry suggestions</btn>
        {:else if !related.length}<txt color={colors.caption}>Try another artist for more suggestions.</txt>{/if}
      {/if}
    </vstack>
  </scrollview>
  <vstack spacing={4} padding={12}>
    {#if error}<txt color="red">{error}</txt>{/if}
    <btn variant="prominent" tint={colors.accent} disabled={(!editing && !selected.length) || busy} onclick={() => save()}>{busy ? "Saving…" : `Continue · ${selected.length} selected`}</btn>
    <btn variant="plain" minheight={44} disabled={busy} onclick={() => editing ? oncancel() : save(true)}>{editing ? "Cancel" : "Skip for now"}</btn>
  </vstack>
</vstack>
