<script lang="ts">
import type { Poll } from "../../api/mod.ts";
import PollOptionList from "../../ui/status/poll-option-list.svelte";

type Props = {
    /** The poll of the published post, which an edit leaves as it is. */
    poll: Poll;
};

let { poll }: Props = $props();
</script>

<div class="fixed-poll">
    <PollOptionList options={poll.options} emojis={poll.emojis} multiple={poll.multiple} />
    <p class="fixed-poll__note">A poll can't be changed after posting.</p>
</div>

<style>
@layer components {
    .fixed-poll {
        display: grid;
        gap: var(--space-2);
        margin-block: var(--space-2);
    }

    .fixed-poll__note {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }
}
</style>
