<!--
@component
The box pages and sidebars are made of: a bar, content and sometimes a foot.
-->
<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLElement> & {
    /** What the bar holds. */
    bar: Snippet;
    children: Snippet;
    /** A last row, under a line. */
    foot?: Snippet;
};

let { bar, children, foot, class: className, ...rest }: Props = $props();
</script>

<section {...rest} class={["panel", className]}>
    <div class="panel__bar">
        {@render bar()}
    </div>
    {@render children()}
    {#if foot}
        <div class="panel__foot">
            {@render foot()}
        </div>
    {/if}
</section>

<style>
@layer components {
    /* Clip, not hidden, which would make a scroller and stop a bar inside from sticking. */
    .panel {
        --edge: var(--border);
        /* The bar's line is the first row's divider. */
        --first-divider: transparent;

        display: flex;
        flex-direction: column;
        overflow: clip;
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-lg);
        background: var(--surface);
    }

    .panel__bar {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-2);
        min-block-size: var(--size-bar);
        padding-inline: var(--post-inset) calc(var(--post-inset) - var(--space-2));
        border-block-end: var(--line) solid var(--border);
    }

    .panel__foot {
        display: flex;
        flex: none;
        align-items: center;
        min-block-size: var(--size-foot);
        padding-inline: var(--post-inset);
        border-block-start: var(--line) solid var(--border);
    }
}
</style>
