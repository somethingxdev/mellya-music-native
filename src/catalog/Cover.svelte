<script lang="ts">
  import { catalogColors, coverRadius } from "./style";

  let { src, size, height = size, bordered = true, dark = false, radius = coverRadius, symbol = "music.note" }: {
    src?: string | null;
    size: number;
    height?: number;
    bordered?: boolean;
    dark?: boolean;
    radius?: number;
    symbol?: string;
  } = $props();
</script>

{#snippet emptyCover()}
  <zstack width={size} {height} background={dark ? "#282827" : catalogColors().muted}>
    <sfsymbol name={symbol} size={size >= 200 ? 50 : size >= 96 ? 30 : 16} color={dark ? "#a4a39f" : catalogColors().caption} />
  </zstack>
{/snippet}

<zstack width={size} {height} {radius} border={bordered ? { color: catalogColors().border, width: 1 } : undefined} clipped a11yhidden>
  {#if src}
    <asyncimage {src} width={size} {height} fit="fill" clipped>
      <placeholder>{@render emptyCover()}</placeholder>
      <failure>{@render emptyCover()}</failure>
    </asyncimage>
  {:else}
    {@render emptyCover()}
  {/if}
</zstack>
