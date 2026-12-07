<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import { undescribed } from "./attachments.ts";
import type { ComposerState } from "./composer-state.svelte.ts";

type Props = {
    composer: ComposerState;
    /** Called when the viewer asks to describe the media that has no description. */
    onDescribe: () => void;
};

let { composer, onDescribe }: Props = $props();

const app = useApp();
const clashAcct = $derived(
    app.session.accounts.find(({ id }) => id === composer.clashWith)?.acct,
);
</script>

<div role="status">
    {#if clashAcct !== undefined}
        <div class="composer-notices__notice">
            <p class="composer-notices__text">@{clashAcct} has a draft for this already.</p>
            <Button variant="soft" onclick={() => composer.resolveClash(false)}>Replace it</Button>
            <Button variant="soft" onclick={() => composer.resolveClash(true)}>Keep both</Button>
        </div>
    {/if}
    {#if composer.askAlt && undescribed(composer.draft) > 0}
        <div class="composer-notices__notice">
            <p class="composer-notices__text">
                Some media has no description, so people using screen readers won't know what it shows.
            </p>
            <Button variant="soft" onclick={onDescribe}>Describe</Button>
            <Button variant="soft" onclick={() => void composer.post()}>Post anyway</Button>
        </div>
    {/if}
</div>

<style>
@layer components {
    .composer-notices__notice {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2) var(--space-3);
        padding: var(--space-3) var(--space-5);
        border-block: 1px solid var(--border);
        background: var(--soft);
    }

    .composer-notices__text {
        flex: 1 1 16rem;
        margin: 0;
        font-size: var(--text-meta);
    }

    @media (width < 43.75em) {
        .composer-notices__notice {
            padding-inline: var(--space-4);
        }
    }
}
</style>
