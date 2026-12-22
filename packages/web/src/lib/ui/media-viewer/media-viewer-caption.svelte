<script lang="ts">
type Props = {
    text: string;
    element?: HTMLElement | null;
};

let { text, element = $bindable(null) }: Props = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex: The keyboard scrolls a long caption, and Safari doesn't focus scrollers. -->
<div
    bind:this={element}
    class="media-viewer__caption"
    role="region"
    aria-label="Alt text"
    tabindex="0"
>
    {text}
</div>

<style>
@layer components {
    .media-viewer__caption {
        /* A short caption sits centred; a long one wraps from the start of a readable column. */
        box-sizing: border-box;
        inline-size: fit-content;
        max-inline-size: min(100%, 36rem);
        /* Half a fifth line shows, so a longer caption reads as one that scrolls. */
        max-block-size: calc(4.5lh + var(--space-1));
        padding: var(--space-1) var(--space-2);
        overflow-y: auto;
        overscroll-behavior: contain;
        font-size: var(--text-md);
        line-height: 1.5;
        text-align: start;
        white-space: pre-wrap;
        text-wrap: pretty;
        overflow-wrap: anywhere;

        /* Inside the box, which clips the ring. */
        &:focus-visible {
            outline: var(--focus-width) solid var(--on-image);
            outline-offset: calc(-1 * var(--focus-width));
        }
    }
}
</style>
