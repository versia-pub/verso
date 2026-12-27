<script lang="ts">
import CountBadge from "./count-badge.svelte";

type Props = {
    label: string;
    /** Shown after the label when above 0, and a screen reader reads it as pending. */
    count?: number;
};

let { label, count }: Props = $props();
</script>

<span class="tab-label">{label}{#if count !== undefined && count > 0}<CountBadge
        class="tab-label__badge"
        {count}
    /><span class="visually-hidden">{count} pending</span>{/if}</span>

<style>
@layer components {
    /* A badge can wrap away from its word even with no space between them. */
    .tab-label:has(:global(.tab-label__badge)) {
        white-space: nowrap;
    }

    .tab-label :global(.tab-label__badge) {
        margin-inline-start: var(--space-1);
    }
}
</style>
