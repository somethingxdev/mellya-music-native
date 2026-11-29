<script lang="ts">
  import Library from "./Library.svelte";
  import Player from "./Player.svelte";
</script>

<tabview>
  <tab title="Player" symbol="play.circle"><Player /></tab>
  <tab title="Library" symbol="music.note.list"><Library /></tab>
</tabview>
