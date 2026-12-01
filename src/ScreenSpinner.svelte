<script lang="ts">
  let { label = "Loading" }: { label?: string } = $props();
</script>

<zstack maxwidth="infinity" maxheight="infinity">
  <progressview a11ylabel={label} />
</zstack>
