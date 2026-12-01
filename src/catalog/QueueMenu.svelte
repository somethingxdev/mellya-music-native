<script lang="ts">
  import { canPlayTrack, customCatalogServer, type Track } from "../lib/catalog";
  import { player, playback } from "../lib/player.svelte";
  import { forDirectPlayback } from "../lib/originals";
  let { track }: { track: Track } = $props();
  function add(next: boolean) { return player.command(() => playback.enqueue(customCatalogServer ? track : forDirectPlayback(track), next, !customCatalogServer)); }
</script>

{#if canPlayTrack(track)}
  <menuview title="Track options" symbol="ellipsis" width={44} height={44}
    disabled={!!player.opening} a11ylabel={`Queue options for ${track.title}`}>
    <label><sfsymbol name="ellipsis" size={18} /></label>
    <btn onclick={() => add(true)}>Play next</btn>
    <btn onclick={() => add(false)}>Add to end of queue</btn>
  </menuview>
{/if}
