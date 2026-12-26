<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { badgeText } from "./badge.ts";

type Props = HTMLAttributes<HTMLSpanElement> & {
    count: number;
};

let { count, class: className, ...rest }: Props = $props();
</script>

<!-- Hidden, since what it counts on has its own accessible text. -->
<span {...rest} class={["count-badge", className]} aria-hidden="true">{badgeText(count)}</span>

<style>
@layer components {
    .count-badge {
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        min-width: 1rem;
        height: 1rem;
        padding-inline: var(--space-1);
        border-radius: var(--radius-pill);
        background: var(--count-badge-fill, var(--accent));
        color: var(--count-badge-text, var(--on-accent));
        font-size: var(--text-xs);
        font-variant-numeric: tabular-nums;
        font-weight: 600;
        line-height: 1;
    }
}
</style>
