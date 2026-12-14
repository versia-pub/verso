<script lang="ts">
import type { LucideIcon } from "@lucide/svelte";
import type { Snippet } from "svelte";

type Props = {
    icon: LucideIcon;
    /** Lets an article that the line isn't inside refer to it. */
    id?: string;
    children: Snippet;
};

let { icon: Icon, id, children }: Props = $props();
</script>

<p {id} class="status-line">
    <Icon size={16} aria-hidden="true" />
    <span>{@render children()}</span>
</p>

<style>
@layer components {
    .status-line {
        display: flex;
        align-items: first baseline;
        gap: var(--space-2);
        margin: 0;
        padding: var(--space-3) var(--post-inset) 0
            calc(var(--post-inset) + var(--post-avatar) + var(--post-gap));
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 600;
        overflow-wrap: anywhere;
    }
}
</style>
