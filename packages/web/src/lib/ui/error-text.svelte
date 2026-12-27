<!--
@component
Says what went wrong, beside a field or a form's buttons. It takes no height without text.
-->
<script lang="ts">
import CircleAlert from "@lucide/svelte/icons/circle-alert";
import type { HTMLAttributes } from "svelte/elements";

type Props = Omit<HTMLAttributes<HTMLParagraphElement>, "children"> & {
    text?: string;
};

let { text, class: className, ...rest }: Props = $props();
</script>

<!-- No space inside, so that the paragraph stays `:empty`. -->
<p {...rest}
    class={["error-text", className]}>{#if text}<CircleAlert size={16} aria-hidden="true" />{text}{/if}</p>

<style>
@layer components {
    .error-text {
        display: flex;
        align-items: flex-start;
        gap: var(--space-1);
        margin: 0;
        color: var(--danger);

        & > :global(svg) {
            flex: none;
            block-size: 1lh;
        }
    }
}
</style>
