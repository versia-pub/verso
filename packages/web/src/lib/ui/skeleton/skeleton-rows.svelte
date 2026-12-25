<script lang="ts">
import type { Snippet } from "svelte";
import Skeleton from "./skeleton.svelte";

type Props = {
    /** What a screen reader hears, like "Loading posts…". Left out when the page announces the loading. */
    label?: string;
    /** How many rows. */
    count?: number;
    /** Leaves the first row without a divider, for one with nothing above it to be divided from. */
    bareFirst?: boolean;
    /** A row, from its index. */
    row: Snippet<[number]>;
};

let { label, count = 6, bareFirst = false, row }: Props = $props();
</script>

<Skeleton {label}>
    <div class="rows">
        {#each { length: count }, index}
            <div class="skeleton-rows__row" class:skeleton-rows__row--bare={bareFirst && index === 0}>
                {@render row(index)}
            </div>
        {/each}
    </div>
</Skeleton>

<style>
@layer components {
    .skeleton-rows__row--bare {
        border-top: 0;
    }
}
</style>
