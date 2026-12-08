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
    disabled={composer.posting || draftsOpen}
/>
{/snippet}

{#snippet drafts()}
    {#if draftCount > 0 || draftsOpen}
        <DraftsPill
    bind:this={draftsPill}
    count={draftCount}
    expanded={draftsOpen}
    disabled={composer.posting}
    onClick={onDrafts}
/>
    {/if}
{/snippet}

<header class="composer-header">
    {#if wide}
        <h2 class="composer-header__title">{title}</h2>
        {@render picker()}
        {@render drafts()}
        <button
            type="button"
            class="composer-header__close"
            aria-label="Close"
            aria-disabled={composer.posting}
            onclick={onClose}
        >
            <X size={20} aria-hidden="true" />
        </button>
    {:else}
        <!-- The negative margin lines the label up with the edge of the content below. -->
        <Button
            variant="ghost"
            style="margin-inline-start: calc(-1 * var(--space-3))"
            aria-disabled={composer.posting}
            onclick={onClose}
        >
            Cancel
        </Button>
        <div class="composer-header__picker">{@render picker()}</div>
        {@render drafts()}
        {#if !draftsOpen}
            {@render post()}
        {/if}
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
        margin-inline-end: var(--space-2);
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
    }

    .composer-header__close {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: var(--size-target);
        height: var(--size-target);
        margin-inline-start: auto;
        padding: 0;
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:not([aria-disabled="true"]):active {
            scale: var(--scale-press);
        }

        &[aria-disabled="true"] {
            opacity: var(--opacity-disabled);
            cursor: default;
        }
    }

    .composer-header__close:focus-visible:not([aria-disabled="true"]) {
        background: var(--soft);
    }

    .composer-header__picker {
        display: flex;
        flex: 1;
        justify-content: center;
        min-width: 0;
    }

    @media (hover: hover) {
        .composer-header__close:not([aria-disabled="true"]):hover {
            background: var(--soft);
        }
    }

    @media (width < 43.75em) {
        .composer-header {
            gap: var(--space-2);
            padding-inline: var(--space-4);
        }
    }
}
</style>
