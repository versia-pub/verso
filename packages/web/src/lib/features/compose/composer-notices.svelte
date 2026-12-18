<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import ListNotice from "../../ui/list-notice.svelte";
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

<div role="status" class="composer-notices">
    {#if clashAcct !== undefined}
        <ListNotice message="@{clashAcct} has a draft for this already.">
            <Button variant="soft" onclick={() => composer.resolveClash(false)}>Replace it</Button>
            <Button variant="soft" onclick={() => composer.resolveClash(true)}>Keep both</Button>
        </ListNotice>
    {/if}
    {#if composer.askAlt && undescribed(composer.draft) > 0}
        <ListNotice
            message="Some media has no description, so people using screen readers won't know what it shows."
        >
            <Button variant="soft" onclick={onDescribe}>Describe</Button>
            <Button variant="soft" onclick={() => void composer.post()}>Post anyway</Button>
        </ListNotice>
    {/if}
</div>

<style>
@layer components {
    .composer-notices {
        padding-inline: var(--space-5);
    }

    @media (width < 43.75em) {
        .composer-notices {
            padding-inline: var(--space-4);
        }
    }
}
</style>
