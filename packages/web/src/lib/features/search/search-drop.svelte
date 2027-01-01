<script lang="ts">
import type { Snippet } from "svelte";

type Props = {
    /** Whether it shows. */
    shown: boolean;
    /** Whether the field is still growing, which it waits for. */
    waits: boolean;
    onAppear: () => void;
    children: Snippet;
};

let { shown, waits, onAppear, children }: Props = $props();

let element = $state<HTMLElement>();

// On desktop it is at most as tall as the window leaves under it. The keyboard of iOS covers its
// end instead of making the window smaller.
$effect(() => {
    const drop = element;
    if (!shown || drop === undefined) return;

    const view = globalThis.visualViewport;
    const measure = (): void => {
        const { top } = drop.getBoundingClientRect();
        drop.style.setProperty("--search-drop-top", `${Math.max(0, top)}px`);

        // Zooming in also makes the visual viewport smaller.
        const covered = view?.scale === 1 ? innerHeight - view.height - view.offsetTop : 0;
        drop.style.setProperty("--search-drop-covered", `${Math.max(0, covered)}px`);
    };
    measure();
    addEventListener("resize", measure);
    view?.addEventListener("resize", measure);
    view?.addEventListener("scroll", measure);

    return () => {
        removeEventListener("resize", measure);
        view?.removeEventListener("resize", measure);
        view?.removeEventListener("scroll", measure);
    };
});
</script>

<!-- A press mustn't take focus from the field before the click. -->
<div
    bind:this={element}
    class="search-drop"
    class:search-drop--waits={waits}
    hidden={!shown}
    role="presentation"
    onanimationend={onAppear}
    onmousedown={(event) => event.preventDefault()}
>
    {@render children()}
</div>

<style>
@layer components {
    /* Under the field and as wide, by the variables of `search-bar.svelte`. */
    .search-drop {
        --edge: var(--pop-border);

        position: absolute;
        inset-block-start: calc(100% + var(--space-1));
        inset-inline-end: var(--search-bar-inset);
        inline-size: var(--search-bar-width);
        /* Ends above the panel's own end, which would clip it. */
        max-block-size: calc(100dvh - var(--search-drop-top, 0px) - var(--space-6));
        overflow-y: auto;
        padding-block: var(--space-1) calc(var(--space-1) + var(--search-drop-covered, 0px));
        border: var(--line) solid var(--edge);
        border-radius: var(--radius-lg);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--edge-ring), var(--shadow-pop);
        overscroll-behavior: contain;

        &[hidden] {
            display: none;
        }
    }

    /* The panel's bar holds it, and would give its rows the margin that keeps focus still. */
    :global(:root .panel__bar) .search-drop :global(*) {
        scroll-margin-block-start: 0;
    }

    @media (prefers-reduced-motion: no-preference) {
        .search-drop.search-drop--waits {
            animation: search-drop-appear var(--duration-fast) var(--ease-out)
                var(--duration-travel) backwards;
        }
    }

    @keyframes search-drop-appear {
        from {
            opacity: 0;
        }
    }

    /* Fills the page under the top bar, which is what it is placed against. */
    @media (width < 43.75em) {
        .search-drop {
            inset-block-start: 100%;
            inset-inline: 0;
            inline-size: auto;
            block-size: calc(100dvh - var(--size-top-bar));
            max-block-size: none;
            border: 0;
            border-radius: 0;
            box-shadow: none;
        }

        :global(.app-shell--tabs) .search-drop {
            block-size: calc(
                100dvh - var(--size-top-bar) - var(--size-tab-bar) - env(safe-area-inset-bottom)
            );
        }

        /* The page behind doesn't scroll. */
        :global(html:has(.top-bar .search-drop:not([hidden]))) {
            overflow: hidden;
        }

        /* Over the floating New post button. */
        :global(.top-bar:has(.search-drop:not([hidden]))) {
            z-index: 5;
        }
    }
}
</style>
