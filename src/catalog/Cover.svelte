<script lang="ts">
  import { catalogColors } from "./style";

  let { src, size, radius = 8, symbol = "music.note" }: {
    src?: string | null;
    size: number;
    radius?: number;
    symbol?: string;
  } = $props();
</script>

{#snippet emptyCover()}
  <zstack width={size} height={size} background={catalogColors().muted}>
    <sfsymbol name={symbol} font={size >= 96 ? "title" : "callout"} color="secondary" />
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
