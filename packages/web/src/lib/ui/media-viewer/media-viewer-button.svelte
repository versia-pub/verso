<script lang="ts">
import type { Snippet } from "svelte";

type Props = {
    /** The accessible name. */
    label: string;
    /** Makes it a link that opens in a new tab. */
    href?: string;
    /** Looks and acts unavailable but stays focusable. */
    disabled?: boolean;
    onclick?: () => void;
    button?: HTMLButtonElement | null;
    children: Snippet;
};

let { label, href, disabled = false, onclick, button = $bindable(null), children }: Props =
    $props();
</script>

{#if href !== undefined}
    <a
    class="media-viewer__button"
    {href}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={label}
>
        {@render children()}
    </a>
{:else}
    <button
    bind:this={button}
    type="button"
    class="media-viewer__button"
    aria-label={label}
    aria-disabled={disabled}
    {onclick}
>
        {@render children()}
    </button>
{/if}

<style>
@layer components {
    .media-viewer__button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        inline-size: var(--size-target);
        block-size: var(--size-target);
        padding: 0;
        border: 0;
        border-radius: var(--radius-pill);
        background: var(--viewer-control);
        color: var(--on-image);
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        @media (hover: hover) {
            &:not([aria-disabled="true"]):hover {
                background: var(--viewer-control-hover);
            }
        }

        &:not([aria-disabled="true"]):active {
            scale: var(--scale-press);
        }

        &:focus-visible {
            outline: var(--focus-width) solid var(--on-image);
            outline-offset: 2px;
        }

        &[aria-disabled="true"] {
            opacity: var(--opacity-disabled);
            cursor: default;
        }
    }
}
</style>
