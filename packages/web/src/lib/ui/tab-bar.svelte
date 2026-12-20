<script lang="ts">
import { prefersReducedMotion } from "svelte/motion";
import type { HTMLAttributes } from "svelte/elements";
import { scrollsToTop } from "../app/tab-scroll.ts";
import { currentEntry, type NavEntry } from "../routes/nav.ts";
import { badgeText } from "./badge.ts";
import NavIcon from "./nav-icon.svelte";

type Props = HTMLAttributes<HTMLElement> & {
    /** The entries that belong in the bar. */
    entries: readonly NavEntry[];
    pathname: string;
    /** How many there are to count on the entries, by their `href`. Zero or none shows no badge. */
    badges?: Readonly<Record<string, number>>;
};

let { entries, pathname, badges = {}, ...rest }: Props = $props();

const current = $derived(currentEntry(entries, pathname));

const toTop = (event: MouseEvent, href: string): void => {
    if (!scrollsToTop(event, href, pathname)) return;

    event.preventDefault();
    globalThis.scrollTo({ top: 0, behavior: prefersReducedMotion.current ? "auto" : "smooth" });
};
</script>

<nav {...rest} class="tab-bar" aria-label="Main">
    {#each entries as entry (entry.href)}
        {@const badge = badges[entry.href] ?? 0}
        <a
            class="tab-bar__tab"
            href={entry.href}
            onclick={(event) => toTop(event, entry.href)}
            aria-current={entry === current ? "page" : undefined}
        >
            <span class="tab-bar__pill">
                <NavIcon icon={entry.icon} size={22} />
                {#if badge > 0}
                    <span class="tab-bar__badge" aria-hidden="true">{badgeText(badge)}</span>
                {/if}
            </span>
            {entry.label}
            {#if badge > 0}
                <span class="visually-hidden">({badge} unread)</span>
            {/if}
        </a>
    {/each}
</nav>

<style>
@layer components {
    .tab-bar {
        --tab-bar-tab-width: 64px;
        --tab-bar-pill-width: 56px;
        --tab-bar-pill-height: 30px;
        position: fixed;
        -webkit-touch-callout: none;
        user-select: none;
        inset: auto 0 0;
        z-index: 3;
        display: flex;
        height: calc(var(--size-tab-bar) + env(safe-area-inset-bottom));
        padding: var(--space-2) var(--space-2) env(safe-area-inset-bottom);
        border-top: 1px solid var(--border);
        background: var(--surface);
    }

    .tab-bar__tab {
        display: flex;
        flex: 1 1 0;
        flex-direction: column;
        align-items: center;
        gap: var(--space-1);
        min-width: var(--tab-bar-tab-width);
        color: var(--muted);
        font-size: var(--text-xs);
        font-weight: 500;
        text-decoration: none;

        &[aria-current="page"] {
            color: var(--current-text);
            font-weight: 600;
        }
    }

    .tab-bar__pill {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        width: var(--tab-bar-pill-width);
        height: var(--tab-bar-pill-height);
        border-radius: var(--radius-pill);
        transition: background-color var(--duration-fast) var(--ease-out);
    }

    /* Starts just right of the icon's centre, so it overlaps only the icon's top-right corner. */
    .tab-bar__badge {
        position: absolute;
        top: -0.25rem;
        inset-inline-start: calc(50% + 0.25rem);
        min-width: 1.25rem;
        height: 1.25rem;
        padding: 0 var(--space-1);
        border: 2px solid var(--surface);
        border-radius: var(--radius-pill);
        background: var(--accent);
        box-sizing: content-box;
        color: var(--on-accent);
        font-size: var(--text-xs);
        font-weight: 600;
        line-height: 1.25rem;
        text-align: center;
    }

    .tab-bar__tab[aria-current="page"] .tab-bar__pill {
        background: var(--accent-strong);
    }

    @media (width >= 43.75em) {
        .tab-bar {
            display: none;
        }
    }
}
</style>
