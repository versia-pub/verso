<script lang="ts">
import ArrowDown from "@lucide/svelte/icons/arrow-down";
import type { PageRefresh } from "../app/page-refresh.svelte.ts";
import { pageScroll } from "./page-scroll.svelte.ts";
import { HOLD, listenForPull } from "./pull-refresh.ts";
import Spinner from "./spinner.svelte";

type Props = {
    refresh: PageRefresh;
};

let { refresh }: Props = $props();

// The offset under the finger, or undefined while nothing pulls.
let pulled = $state<number>();
let indicator = $state<HTMLElement>();

const offset = $derived(pulled ?? (refresh.running ? HOLD : 0));

// `listenForPull` asks for `top` at once, so this listens again for a new scroller, which opens
// unscrolled without a scroll event.
$effect(() =>
    listenForPull({
        top: () => pageScroll.top,
        ready: () => !refresh.running,
        move: (next) => (pulled = next),
        release: (far) => {
            pulled = undefined;
            if (far) void refresh.run();
        },
    })
);

// The cleanup unstyles the elements it moved, which a navigation may have replaced since.
$effect(() => {
    if (indicator === undefined || (pulled === undefined && offset === 0)) return;

    const moved = indicator.parentElement?.querySelectorAll<HTMLElement>(
        ":scope > .panel",
    ) ?? [];
    for (const element of moved) {
        if (pulled !== undefined) element.style.transition = "none";
        element.style.translate = `0 ${offset}px`;
    }

    return () => {
        for (const element of moved) {
            element.style.removeProperty("translate");
            element.style.removeProperty("transition");
        }
    };
});
</script>

<div
    bind:this={indicator}
    class="pull-refresh"
    class:pull-refresh--shown={offset > 0}
    class:pull-refresh--pulling={pulled !== undefined}
    class:pull-refresh--ready={offset >= HOLD}
    class:pull-refresh--running={refresh.running}
    style:opacity={offset > 0 ? Math.min(1, offset / HOLD) : undefined}
    style:translate={offset > 0 ? `0 calc(${offset / 2}px - 50%)` : undefined}
    aria-hidden="true"
>
    <span class="pull-refresh__arrow"><ArrowDown size={24} /></span>
    <span class="pull-refresh__loader"><Spinner size={24} /></span>
</div>

<style>
@layer components {
    /* Stops the browser's own pull to reload. */
    :global(html:has(.pull-refresh)) {
        overscroll-behavior-y: contain;
    }

    /* A short page pushed down would show a scrollbar for as long as it is held. */
    :global(.app-shell:has(.pull-refresh)) {
        overflow-y: clip;
    }

    :global(.app-shell__main:has(> .pull-refresh)) {
        position: relative;
    }

    :global(.app-shell__main:has(> .pull-refresh) > .panel) {
        transition: translate var(--duration-base) var(--ease-out);
    }

    /* Centred on the middle of the gap the page leaves under the top bar. */
    .pull-refresh {
        position: absolute;
        inset: 0 0 auto;
        display: grid;
        place-items: center;
        color: var(--muted);
        opacity: 0;
        translate: 0 -50%;
        visibility: hidden;
        pointer-events: none;
        transition:
            translate var(--duration-base) var(--ease-out),
            opacity var(--duration-base) var(--ease-out),
            color var(--duration-fast) var(--ease-out),
            visibility var(--duration-base);

        &.pull-refresh--shown {
            visibility: visible;
        }

        &.pull-refresh--ready {
            color: var(--text);
        }

        &.pull-refresh--pulling {
            transition: color var(--duration-fast) var(--ease-out);
        }
    }

    /* A profile's picture is behind the gap on wide screens. */
    @media (width >= 43.75em) {
        :global(.app-shell__main:has(> .page-backdrop)) .pull-refresh::before {
            content: "";
            grid-area: 1 / 1;
            width: var(--size-avatar);
            height: var(--size-avatar);
            border-radius: 50%;
            background: var(--surface);
            box-shadow: var(--shadow-pop);
        }
    }

    /* The icons swap back only once the indicator has faded, so no arrow shows on the way out. */
    .pull-refresh__arrow {
        display: flex;
        grid-area: 1 / 1;
        transition:
            rotate var(--duration-base) var(--ease-out),
            opacity 0s var(--duration-base);
    }

    .pull-refresh__loader {
        display: flex;
        grid-area: 1 / 1;
        opacity: 0;
        transition: opacity 0s var(--duration-base);
    }

    .pull-refresh--ready .pull-refresh__arrow {
        rotate: 180deg;
    }

    .pull-refresh--pulling :is(.pull-refresh__arrow, .pull-refresh__loader) {
        transition-delay: 0s;
    }

    .pull-refresh--running .pull-refresh__arrow {
        opacity: 0;
        transition: none;
    }

    .pull-refresh--running .pull-refresh__loader {
        opacity: 1;
        transition: none;
    }

    .pull-refresh:not(.pull-refresh--running) :global(.spinner) {
        animation: none;
    }
}
</style>
