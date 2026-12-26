<script lang="ts">
import type { Status } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Avatar from "../../ui/avatar.svelte";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { nameOf, plainNameOf } from "../../ui/status/name.ts";
import { viewerOf } from "../../ui/viewer.ts";

type Props = {
    /** The opened post. */
    status: Status;
};

let { status }: Props = $props();

const app = useApp();
const shown = $derived(status.reblog ?? status);
const own = $derived(shown.account.id === app.session.currentId);
const viewer = $derived(viewerOf(app.session));
// Names the button without the codes of the name's custom emojis.
const label = $derived(
    own ? "Reply to your post…" : `Reply to ${plainNameOf(shown.account)}…`,
);
</script>

<button
    type="button"
    class="reply-row"
    aria-haspopup="dialog"
    aria-label={label}
    onclick={() => app.composer.open({ replyTo: shown })}
>
    <Avatar name={viewer?.name ?? ""} src={viewer?.src} />
    <span class="truncate">
        {#if own}
            {label}
        {:else}
            Reply to <bdi><EmojiText
                    text={nameOf(shown.account)}
                    emojis={shown.account.emojis}
                /></bdi>…
        {/if}
    </span>
</button>

<style>
@layer components {
    .reply-row {
        --avatar-size: var(--post-avatar);

        display: flex;
        align-items: center;
        gap: var(--post-gap);
        width: 100%;
        padding: var(--row-pad) var(--post-inset);
        border-top: var(--line) solid var(--border);
        color: var(--muted);
        font-size: var(--text-md);
        text-align: start;
        transition: background-color var(--duration-fast) var(--ease-out);

        @media (hover: hover) {
            &:hover {
                background: var(--hover);
            }
        }

        &:active {
            background: var(--press);
        }

        /* Inset, since the sheet clips. */
        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }
    }
}
</style>
