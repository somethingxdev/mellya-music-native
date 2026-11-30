<script lang="ts">
  import type { Color } from "swiftui-svelte/elements";
  import { env } from "swiftui-svelte/env";
  import { genreArtwork, type CatalogItem, type Shelf } from "../lib/catalog";
  import { catalogColors, cossRadius, displayFont } from "./style";

  let { shelf, onopen }: { shelf: Shelf; onopen: (item: CatalogItem) => void } = $props();
  const width = $derived(Math.min(150, Math.max(122, (env.viewportWidth - 44) / 2)));
  const height = $derived(Math.round(width * 4 / 3 + Math.max(0, env.fontScale - 1) * 44));
  const rowCount = $derived(shelf.items.length > 12 ? 2 : 1);
</script>

<vstack alignment="leading" spacing={16}>
  <txt font="title3" fontname={displayFont} size={20} tracking={-0.5} a11ytraits="header">{shelf.title}</txt>
  <scrollview axes="horizontal" indicators={false} height={rowCount * height + (rowCount - 1) * 12}>
    <lazyhgrid rows={Array.from({ length: rowCount }, () => ({ fixed: height }))} spacing={12}>
      {#each shelf.items as genre (genre.id)}
        {@const wash = genre.color && /^#[0-9a-f]{6}$/i.test(genre.color)
          ? `${genre.color}${env.colorScheme === "dark" ? "80" : "8c"}` as Color
          : "clear"}
        <btn variant="plain" onclick={() => onopen(genre)} a11ylabel={genre.title}>
          <zstack width={width} height={height} background={catalogColors().muted} radius={cossRadius.card}
            border={{ color: catalogColors().border, width: 1 }} clipped pressed={{ opacity: 0.72 }}>
            <rectangle fill={{ radial: [wash, "clear"], center: "bottom", endRadius: width }}
              width={width} height={height} a11yhidden />
            <vstack alignment="leading" spacing={2} padding={12} maxwidth="infinity" maxheight="infinity">
              <txt font="headline" fontname={displayFont} size={18} lines={2}
                maxwidth="infinity" framealignment="leading">{genre.title}</txt>
              <spacer minlength={0} />
              {#if genreArtwork(genre.title)}
                <asyncimage src={genreArtwork(genre.title)} fit="fit" width={width - 24} height={width - 24} a11yhidden>
                  <placeholder><spacer /></placeholder>
                </asyncimage>
              {/if}
            </vstack>
          </zstack>
        </btn>
      {/each}
    </lazyhgrid>
  </scrollview>
</vstack>
