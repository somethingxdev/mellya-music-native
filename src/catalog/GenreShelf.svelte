<script lang="ts">
  import type { Color } from "@sveltenative/swiftui/elements";
  import { env } from "@sveltenative/swiftui/env";
  import { genreArtwork, type CatalogItem, type Shelf } from "../lib/catalog";
  import { coverRadius, displayFont } from "./style";

  let { shelf, onopen }: { shelf: Shelf; onopen: (item: CatalogItem) => void } = $props();
  const columns = $derived(env.fontScale > 1.4 ? 2 : 3);
  const gutter = $derived(env.viewportWidth >= 700 ? 32 : 20);
  const width = $derived(Math.min(174, Math.floor((env.viewportWidth - 2 * gutter - (columns - 1) * 8) / columns)));
  const height = $derived(Math.max(76, Math.round(width * 0.72)) + Math.max(0, env.fontScale - 1) * 32);
  const rowCount = $derived(shelf.items.length > columns ? 2 : 1);
  const moods: Record<string, { color: Color; symbol: string }> = {
    chill: { color: "#3e437c", symbol: "moon.stars" },
    commute: { color: "#6b3b26", symbol: "car.side" },
    energize: { color: "#65511b", symbol: "bolt" },
    "feel good": { color: "#215846", symbol: "sun.max" },
    focus: { color: "#254966", symbol: "headphones" },
    gaming: { color: "#513367", symbol: "gamecontroller" },
  };
</script>

<vstack alignment="leading" spacing={10} maxwidth="infinity">
  <txt font="title3" fontname={displayFont} size={20} tracking={-0.4} a11ytraits="header">{shelf.title}</txt>
  <scrollview axes="horizontal" indicators={false} height={rowCount * height + (rowCount - 1) * 8}>
    <lazyhgrid rows={Array.from({ length: rowCount }, () => ({ fixed: height }))} spacing={8}>
      {#each shelf.items as genre (genre.id)}
        {@const mood = moods[genre.title.toLowerCase()]}
        {@const wash = mood?.color ?? (genre.color && /^#[0-9a-f]{6}$/i.test(genre.color)
          ? `${genre.color}68` as Color : "#60e5b730")}
        {@const artwork = genreArtwork(genre.title) || genre.thumbnail}
        <btn variant="plain" onclick={() => onopen(genre)} a11ylabel={genre.title}>
          <zstack width={width} height={height} background="#17191d" radius={coverRadius + 2}
            clipped pressed={{ opacity: 0.72 }}>
            <rectangle fill={{ linear: [wash, "#15161a"], start: "topTrailing", end: "bottomLeading" }}
              maxwidth="infinity" maxheight="infinity" a11yhidden />
            <hstack maxwidth="infinity" maxheight="infinity" framealignment="topTrailing" padding={8} a11yhidden>
              <sfsymbol name={mood?.symbol ?? "waveform"} size={34} color="#ffffff66" />
            </hstack>
            {#if artwork}
              <hstack maxwidth="infinity" framealignment="trailing" a11yhidden>
                <asyncimage src={artwork} fit="fit" width={height} height={height} opacity={0.56} a11yhidden>
                  <placeholder><spacer /></placeholder>
                </asyncimage>
              </hstack>
              <rectangle fill={{ linear: ["#10111300", "#101113e8"], start: "top", end: "bottom" }}
                maxwidth="infinity" maxheight="infinity" a11yhidden />
            {/if}
            <txt font="subheadline" weight="semibold" color="white" lines={2} padding={10}
              maxwidth="infinity" maxheight="infinity" framealignment="bottomLeading">{genre.title}</txt>
          </zstack>
        </btn>
      {/each}
    </lazyhgrid>
  </scrollview>
</vstack>
