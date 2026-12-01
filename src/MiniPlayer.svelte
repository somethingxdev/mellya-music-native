<script lang="ts">
  import type { SupabaseClient } from "@supabase/supabase-js";
  import type { DragValue } from "@sveltenative/swiftui/elements";
  import { canPlayTrack, type Track } from "./lib/catalog";
  import { playback, player } from "./lib/player.svelte";
  import Cover from "./catalog/Cover.svelte";
  import LikeButton from "./catalog/LikeButton.svelte";

  let { track, api, userId, onplayer, ondrag, glass = false }: {
    track: Track; api: SupabaseClient | null; userId?: string;
    onplayer: () => void; ondrag: (drag: DragValue) => void; glass?: boolean;
  } = $props();
  const ink = $derived(glass ? "primary" : "white");
  const state = $derived(player.state);
</script>

<vstack spacing={0} padding={{ horizontal: glass ? 8 : 20, bottom: glass ? 0 : 8 }} maxwidth="infinity">
  {#if player.error || state?.error}<txt color="red" font="footnote">{player.error || state?.error}</txt>{/if}
  <hstack spacing={0} maxwidth="infinity">
    <btn variant="plain" maxwidth="infinity" onclick={onplayer} {ondrag}
      a11ylabel={`Open player, ${track.title}${track.artist ? `, ${track.artist}` : ""}`}>
      <hstack spacing={8} minheight={44} maxwidth="infinity" framealignment="leading">
        <Cover src={track.thumbnail} size={glass ? 32 : 46} radius={glass ? 6 : 9} bordered={false} dark />
        <txt font="subheadline" weight="semibold" color={ink} lines={1} maxwidth="infinity" framealignment="leading">{track.title}</txt>
      </hstack>
    </btn>
    <btn variant="plain" width={44} height={44}
      onclick={() => player.command(() => playback.toggle())} a11ylabel={state?.playing ? "Pause" : "Play"}>
      <sfsymbol name={state?.playing ? "pause.fill" : "play.fill"} size={20} color={ink} a11yhidden />
    </btn>
    <btn variant="plain" width={44} height={44} disabled={!state?.tracks[(state.index ?? -1) + 1]}
      onclick={() => player.command(() => playback.next())} a11ylabel="Next track">
      <sfsymbol name="forward.end.fill" size={20} color={ink} a11yhidden />
    </btn>
    {#if api && userId && !track.id.startsWith("demo-") && canPlayTrack(track)}
      {#key `${userId}:${track.id}`}<LikeButton {api} {userId} {track} color={ink} />{/key}
    {:else}
      <btn variant="plain" width={44} height={44} disabled a11ylabel="Add to Liked">
        <sfsymbol name="heart" size={20} color={ink} a11yhidden />
      </btn>
    {/if}
  </hstack>
</vstack>
