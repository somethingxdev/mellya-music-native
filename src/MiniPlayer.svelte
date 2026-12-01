<script lang="ts">
  import { env } from "@sveltenative/swiftui/env";
  import type { DragValue } from "@sveltenative/swiftui/elements";
  import { playback, player } from "./lib/player.svelte";
  import Cover from "./catalog/Cover.svelte";

  let { onplayer, ondrag, glass = false, inline = false }: { onplayer: () => void; ondrag: (drag: DragValue) => void; glass?: boolean; inline?: boolean } = $props();
  const ink = $derived(glass ? "primary" : "white");
  const state = $derived(player.state);
  const track = $derived(player.current);
  const progress = $derived(state && state.duration > 0 ? Math.max(0, Math.min(1, state.position / state.duration)) : 0);
</script>

<vstack spacing={2} padding={{ horizontal: glass ? 8 : 20, bottom: glass ? 0 : 8 }} maxwidth="infinity">
  {#if player.error || state?.error}<txt color="red" font="footnote">{player.error || state?.error}</txt>{/if}
  <hstack spacing={8} maxwidth="infinity">
    <btn variant="plain" maxwidth="infinity" onclick={onplayer} {ondrag}
      a11ylabel={track ? `Open player, ${track.title}${track.artist ? `, ${track.artist}` : ""}` : "Open empty player"}>
      <hstack spacing={12} minheight={48} maxwidth="infinity" framealignment="leading">
        <Cover src={track?.thumbnail} size={glass ? 32 : 46} radius={glass ? 6 : 9} bordered={false} dark />
        <vstack alignment="leading" spacing={2} maxwidth="infinity" framealignment="leading">
          <txt font="subheadline" weight="semibold" color={ink} lines={1}>{track?.title ?? "Nothing playing"}</txt>
          {#if track?.artist}<txt font="caption" color={glass ? "secondary" : "#bab9b7"} lines={1}>{track.artist}</txt>{/if}
        </vstack>
      </hstack>
    </btn>
    {#if !glass}<airplaypicker width={44} height={44} a11ylabel="Choose audio output" />{/if}
    <btn variant="plain" width={44} height={44} disabled={!state?.tracks.length}
      onclick={() => player.command(() => playback.toggle())} a11ylabel={state?.playing ? "Pause" : "Play"}>
      <sfsymbol name={glass ? (state?.playing ? "pause.fill" : "play.fill") : (state?.playing ? "pause.circle.fill" : "play.circle.fill")} size={glass ? 20 : 34} color={ink} a11yhidden />
    </btn>
    {#if glass && !inline}
      <btn variant="plain" width={44} height={44} disabled={!state || (state.index ?? -1) + 1 >= state.tracks.length}
        onclick={() => player.command(() => playback.next())} a11ylabel="Next track">
        <sfsymbol name="forward.fill" size={20} color={ink} a11yhidden />
      </btn>
    {/if}
  </hstack>
  {#if !glass && track && state && state.duration > 0}
    <hstack spacing={0} padding={{ leading: 58 }} maxwidth="infinity" a11yhidden>
      <zstack alignment="leading" height={2} background="#474746" radius={1} maxwidth="infinity" clipped>
        <rectangle fill="white" width={Math.max(0, env.viewportWidth - 98) * progress} height={2} />
      </zstack>
    </hstack>
  {/if}
</vstack>
