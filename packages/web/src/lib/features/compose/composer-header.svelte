<script lang="ts">
import X from "@lucide/svelte/icons/x";
import type { Snippet } from "svelte";
import Button from "../../ui/button.svelte";
import { useApp } from "../../ui/app-context.ts";
import AccountPicker from "./account-picker.svelte";
import type { ComposerState } from "./composer-state.svelte.ts";
import DraftsPill from "./drafts-pill.svelte";

type Props = {
    composer: ComposerState;
    title: string;
    /** Whether the layout is the wide one, with the title and a Close button. */
    wide: boolean;
    /** How many other drafts there are. */
    draftCount: number;
    /** Whether the drafts list shows in place of the post. */
    draftsOpen: boolean;
    /** The Post button, which the narrow layout shows here. */
    post: Snippet;
    /** Called to close the dialog. */
    onClose: () => void;
    /** Called to open or close the drafts list. */
    onDrafts: () => void;
};

let { composer, title, wide, draftCount, draftsOpen, post, onClose, onDrafts }: Props = $props();

const app = useApp();

let draftsPill = $state<ReturnType<typeof DraftsPill>>();

/** Puts focus on the drafts pill. */
export const focusDrafts = (): void => draftsPill?.focus();
</script>

{#snippet picker()}
    <AccountPicker
    session={app.session}
    value={composer.accountId}
    onChange={(id) => composer.switchAccount(id)}
    disabled={draftsOpen}
/>
{/snippet}

{#snippet drafts()}
    {#if draftCount > 0 || draftsOpen}
        <DraftsPill
    bind:this={draftsPill}
    count={draftCount}
    expanded={draftsOpen}
    onClick={onDrafts}
/>
    {/if}
{/snippet}

{#snippet heading()}
    <h2 class="composer-header__title">{title}</h2>
{/snippet}

<header class="composer-header">
    {#if wide}
        {#if composer.edit !== undefined}
            {@render heading()}
        {:else}
            <h2 class="visually-hidden">{title}</h2>
            {@render picker()}
            {@render drafts()}
        {/if}
        <Button
            variant="icon"
            class="composer-header__close"
            aria-label="Close"
            onclick={onClose}
        >
            <X size={20} aria-hidden="true" />
        </Button>
    {:else}
        <!-- The negative margin lines the label up with the edge of the content below. -->
        <Button
            variant="ghost"
            style="justify-self: start; margin-inline-start: calc(-1 * var(--space-3))"
            onclick={onClose}
        >
            Cancel
        </Button>
        {#if composer.edit !== undefined}
            {@render heading()}
        {:else}
            <div class="composer-header__picker">{@render picker()}</div>
        {/if}
        <div class="composer-header__end">
            {#if composer.edit === undefined}
                {@render drafts()}
            {/if}
            {#if !draftsOpen}
                {@render post()}
            {/if}
        </div>
    {/if}
</header>

<style>
@layer components {
    .composer-header {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-5);
    }

    .composer-header__title {
        margin: 0;
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
    }

    /* The 20px X ends where the Post button does, and its button's box hangs outside. */
    :global(.composer-header__close) {
        margin-inline: auto calc((20px - var(--size-target)) / 2);
    }

    .composer-header__picker {
        display: flex;
        justify-content: center;
        min-width: 0;
    }

    .composer-header__end {
        display: flex;
        justify-content: flex-end;
        gap: var(--space-2);
    }

    @media (width < 43.75em) {
        .composer-header {
            display: grid;
            /* The account is centred unless one side's buttons need more than an equal share. */
            grid-template-columns: 1fr minmax(0, auto) 1fr;
            gap: var(--space-2);
            padding-inline: var(--space-4);
            container-type: inline-size;
        }

        .composer-header__title {
            text-align: center;
        }

        /* Large text leaves no room for the account or title beside Post, which takes a second line. */
        @container (width < 15rem) {
            .composer-header__picker {
                grid-column: 2 / -1;
                justify-content: flex-end;
            }

            .composer-header__title {
                grid-column: 2 / -1;
                text-align: end;
            }

            .composer-header__end {
                grid-column: 1 / -1;
            }
        }
    }
}
</style>
