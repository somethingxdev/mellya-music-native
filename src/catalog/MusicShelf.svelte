<script lang="ts">
  import { env } from "@sveltenative/swiftui/env";
  import type { CatalogItem, Shelf, Track } from "../lib/catalog";
  import Cover from "./Cover.svelte";
  import QueueMenu from "./QueueMenu.svelte";
  import { catalogColors, coverRadius, displayFont } from "./style";

  let { shelf, onopen, onplay, currentId, openingId, playing = false, limit = 9, ranked = false }: {
    shelf: Shelf;
    onopen: (item: CatalogItem) => void;
    onplay?: (track: Track, queue: Track[]) => void;
    currentId?: string;
    openingId?: string;
    playing?: boolean;
    limit?: number;
    ranked?: boolean;
  } = $props();

  let expanded = $state(false);
  const tracks = $derived(expanded ? shelf.tracks : shelf.tracks.slice(0, limit));
  const colors = $derived(catalogColors());
  const size = $derived(env.viewportWidth >= 700 ? 192 : env.viewportWidth < 390 ? 140 : 154);
  const columns = $derived(env.fontScale > 1.4 ? 1 : env.viewportWidth >= 1000 ? 3 : env.viewportWidth >= 650 ? 2 : 1);
</script>

<vstack alignment="leading" spacing={12} maxwidth="infinity">
  {#if shelf.title || shelf.tracks.length > limit}
    <hstack spacing={12} minheight={32}>
      <txt font="title2" fontname={displayFont} size={26} tracking={-0.6} a11ytraits="header"
        maxwidth="infinity" framealignment="leading">{shelf.title}</txt>
      {#if shelf.tracks.length > limit}
        <btn variant="plain" minheight={44} pressed={{ opacity: 0.72 }} onclick={() => (expanded = !expanded)}>
          <txt font="subheadline" weight="semibold" color={colors.accent}>
            {expanded ? "Show less" : `${shelf.tracks.length - limit} more`}
          </txt>
        </btn>
      {/if}
    </hstack>
  {/if}
  {#if shelf.items.length}
    <scrollview axes="horizontal" indicators={false} snap="view">
      <lazyhstack alignment="top" spacing={14}>
        {#each shelf.items as item (item.id)}
          {@const artist = item.kind === "artist"}
          <btn variant="plain" onclick={() => onopen(item)}>
            <vstack alignment={artist ? "center" : "leading"} spacing={8} width={size} pressed={{ opacity: 0.72 }}>
              <Cover src={item.thumbnail} {size} radius={artist ? size / 2 : coverRadius}
                symbol={artist ? "person.crop.circle" : "music.note"} />
              <vstack alignment={artist ? "center" : "leading"} spacing={2}>
                <txt font="headline" lines={1}>{item.title}</txt>
                {#if item.subtitle}
                  <txt font="footnote" color={colors.caption} lines={1}>
                    {artist ? item.subtitle.replace(/^Artist\s*[•·]\s*/, "") : item.subtitle}
                  </txt>
                {/if}
              </vstack>
            </vstack>
          </btn>
        {/each}
      </lazyhstack>
    </scrollview>
  {/if}
  {#if tracks.length}
    <lazyvgrid {columns} spacing={0}>
      {#each tracks as track, index (track.id)}
        {@const current = track.id === currentId}
        <hstack spacing={0} maxwidth="infinity">
        <btn variant="plain" maxwidth="infinity" onclick={() => onplay?.(track, shelf.tracks)}
          a11ytraits={current ? "selected" : undefined}
          a11ylabel={`Play ${track.title}${track.artist ? `, ${track.artist}` : ""}`}>
          <hstack spacing={12} padding={{ trailing: 8, vertical: 6 }} maxwidth="infinity"
            framealignment="leading" pressed={{ opacity: 0.72 }}>
            {#if ranked}<txt font="caption" design="monospaced" color={colors.caption} width={22}>{String(index + 1).padStart(2, "0")}</txt>{/if}
            <Cover src={track.thumbnail} size={48} />
            <vstack alignment="leading" spacing={2} maxwidth="infinity" framealignment="leading">
              <txt font="subheadline" weight="semibold" lines={2}>{track.title}</txt>
              {#if track.artist}
                <txt font="caption" color={colors.caption} lines={1}>{track.artist}</txt>
              {/if}
            </vstack>
            {#if track.id === openingId}
              <progressview controlsize="small" a11ylabel="Opening track" />
            {:else if current}
              <sfsymbol name={playing ? "waveform" : "pause.fill"} font="callout" color={colors.accent} a11yhidden />
            {/if}
          </hstack>
        </btn>
        <QueueMenu {track} />
        </hstack>
      {/each}
    </lazyvgrid>
  {/if}
</vstack>
