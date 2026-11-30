<script lang="ts">
  import { catalogColors, coverRadius } from "./style";

  let { src, size, radius = coverRadius, symbol = "music.note" }: {
    src?: string | null;
    size: number;
    radius?: number;
    symbol?: string;
  } = $props();
</script>

{#snippet emptyCover()}
  <zstack width={size} height={size} background={catalogColors().muted}>
    <sfsymbol name={symbol} size={size >= 200 ? 50 : size >= 96 ? 30 : 16} color={catalogColors().caption} />
  </zstack>
{/snippet}

<zstack width={size} height={size} {radius} border={{ color: catalogColors().border, width: 1 }} clipped a11yhidden>
  {#if src}
    <asyncimage {src} width={size} height={size} fit="fill" clipped>
      <placeholder>{@render emptyCover()}</placeholder>
      <failure>{@render emptyCover()}</failure>
    </asyncimage>
  {:else}
    {@render emptyCover()}
  {/if}
</zstack>
