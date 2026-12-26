<script lang="ts">
import { onDestroy, type Snippet } from "svelte";
import { SKELETON_DELAY, skeletonRun } from "./run.ts";

type Props = {
    /** What a screen reader hears, like "Loading posts…". Left out when the page announces the loading. */
    label?: string;
    /** The placeholder shapes. */
    children: Snippet;
};

let { label, children }: Props = $props();

const age = skeletonRun.enter();
let shown = $state(age >= SKELETON_DELAY);
const timer = age >= SKELETON_DELAY
    ? undefined
    : setTimeout(() => (shown = true), SKELETON_DELAY - age);

onDestroy(() => {
    clearTimeout(timer);
    skeletonRun.leave();
});
</script>

<div class="skeleton">
    {#if label !== undefined}
        <!-- Empty at first, as a live region announces only what changes in it. -->
        <p class="visually-hidden" role="status">{shown ? label : ""}</p>
    {/if}
    <div class="skeleton__fade" class:skeleton__fade--shown={shown} aria-hidden="true">
        <!-- The negative delay carries the pulse's phase on from an earlier stage. -->
        <div class="skeleton__pulse" style:animation-delay="{-age}ms">
            {@render children()}
        </div>
    </div>
</div>

<style>
@layer components {
    .skeleton__fade {
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--duration-base) var(--ease-out);

        &.skeleton__fade--shown {
            opacity: 1;
        }
    }

    .skeleton__pulse {
        mask-image: var(--skeleton-mask, linear-gradient(#000 65%, transparent));
        animation: skeleton-pulse var(--duration-loop) ease-in-out infinite;

        /* The shapes are only backgrounds, which forced colours take away. */
        @media (forced-colors: active) {
            --skeleton: GrayText;
            --row-divider: GrayText;
            forced-color-adjust: none;
        }
    }

    @keyframes skeleton-pulse {
        50% {
            opacity: 0.5;
        }
    }
}
</style>
