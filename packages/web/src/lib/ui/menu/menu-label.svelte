<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLParagraphElement> & { children: Snippet };

let { children, ...rest }: Props = $props();
</script>

<p {...rest} class="menu-label">{@render children()}</p>

<style>
@layer components {
    .menu-label {
        margin: 0;
        padding: var(--space-2) var(--space-3) var(--space-1);
        color: var(--muted);
        font-size: var(--text-meta);
        font-weight: 600;
    }
}
</style>
