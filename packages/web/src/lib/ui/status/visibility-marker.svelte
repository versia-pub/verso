<script lang="ts">
import type { Visibility } from "../../api/mod.ts";
import { visibilityLabel } from "./focal.ts";
import VisibilityIcon from "./visibility-icon.svelte";

type Props = {
    /** Who can see the post. Nothing shows for a public one. */
    visibility: Visibility;
};

let { visibility }: Props = $props();

const label = $derived(visibilityLabel(visibility));
</script>

{#if visibility !== "public"}
    <span class="visibility-marker" role="img" aria-label={label} title={label}>
    <VisibilityIcon {visibility} size={16} />
</span>
{/if}

<style>
@layer components {
    .visibility-marker {
        display: inline-flex;
        color: var(--muted);
        /* In a line of text, centres the icon on the digits and capitals. */
        vertical-align: calc((1cap - 16px) / 2);

        /* Above a neighbour's press target, so its own tooltip still shows. */
        @media (hover: hover) {
            position: relative;
            z-index: 1;
        }
    }
}
</style>
