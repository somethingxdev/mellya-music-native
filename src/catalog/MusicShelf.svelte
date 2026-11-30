<script lang="ts">
  import { env } from "swiftui-svelte/env";
  import type { CatalogItem, Shelf, Track } from "../lib/catalog";
  import Cover from "./Cover.svelte";
  import { catalogColors, cossRadius, displayFont, mediumFont, textFont } from "./style";

  let { shelf, onopen, onplay, currentId, openingId, playing = false, limit = 9 }: {
    shelf: Shelf;
    onopen: (item: CatalogItem) => void;
    onplay?: (track: Track, queue: Track[]) => void;
    currentId?: string;
    openingId?: string;
    playing?: boolean;
    limit?: number;
  } = $props();

  let expanded = $state(false);
  const tracks = $derived(expanded ? shelf.tracks : shelf.tracks.slice(0, limit));
  const colors = $derived(catalogColors());
  const size = $derived(env.viewportWidth >= 700 ? 176 : 144);
  const columns = $derived(env.fontScale > 1.4 ? 1 : env.viewportWidth >= 1000 ? 3 : env.viewportWidth >= 650 ? 2 : 1);
</script>

<vstack alignment="leading" spacing={16}>
  {#if shelf.title || shelf.tracks.length > limit}
    <hstack spacing={12} minheight={32}>
      <txt font="title2" fontname={displayFont} size={24} tracking={-0.6} a11ytraits="header"
        maxwidth="infinity" framealignment="leading">{shelf.title}</txt>
      {#if shelf.tracks.length > limit}
        <btn variant="plain" minheight={36} onclick={() => (expanded = !expanded)}>
          <txt font="subheadline" fontname={mediumFont} size={13} color={colors.foreground}
            padding={{ horizontal: 10, vertical: 6 }} background={colors.muted}
            radius={cossRadius.md} border={{ color: colors.border, width: 1 }}>
            {expanded ? "Show less" : `${shelf.tracks.length - limit} more`}
          </txt>
        </btn>
      {/if}
    </hstack>
  {/if}
  {#if shelf.items.length}
    <scrollview axes="horizontal" indicators={false} snap="view">
      <lazyhstack alignment="top" spacing={20}>
        {#each shelf.items as item (item.id)}
          {@const artist = item.kind === "artist"}
          <btn variant="plain" onclick={() => onopen(item)}>
            <vstack alignment={artist ? "center" : "leading"} spacing={10} width={size} pressed={{ opacity: 0.72 }}>
              <Cover src={item.thumbnail} {size} radius={artist ? size / 2 : cossRadius.xl}
                symbol={artist ? "person.crop.circle" : "music.note"} />
              <vstack alignment={artist ? "center" : "leading"} spacing={2}>
                <txt font="subheadline" fontname={mediumFont} size={14} lines={1}>{item.title}</txt>
                {#if item.subtitle}
                  <txt font="caption" fontname={textFont} size={12} color={colors.caption} lines={1}>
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
      {#each tracks as track (track.id)}
        {@const current = track.id === currentId}
        <btn variant="plain" onclick={() => onplay?.(track, shelf.tracks)}
          a11ylabel={`${current && playing ? "Pause" : "Play"} ${track.title}${track.artist ? `, ${track.artist}` : ""}`}>
          <hstack spacing={12} padding={{ horizontal: 10, vertical: 8 }} radius={cossRadius.lg} maxwidth="infinity"
            framealignment="leading" background={current ? colors.muted : "clear"}
            border={current ? { color: colors.border, width: 1 } : undefined}
            pressed={{ background: colors.pressed, opacity: 0.72 }}>
            <Cover src={track.thumbnail} size={48} radius={6} />
            <vstack alignment="leading" spacing={2} maxwidth="infinity" framealignment="leading">
              <txt font="subheadline" fontname={mediumFont} size={14} lines={2}>{track.title}</txt>
              {#if track.artist}
                <txt font="caption" fontname={textFont} size={12} color={colors.caption} lines={1}>{track.artist}</txt>
              {/if}
            </vstack>
            {#if track.id === openingId}
              <progressview controlsize="small" a11ylabel="Opening track" />
            {:else if current}
              <sfsymbol name={playing ? "waveform" : "pause.fill"} font="callout" a11yhidden />
            {/if}
          </hstack>
        </btn>
      {/each}
    </lazyvgrid>
  {/if}
</vstack>
