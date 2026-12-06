<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { currentEntry, type NavEntry } from "../routes/nav.ts";
import NavIcon from "./nav-icon.svelte";

type Props = HTMLAttributes<HTMLElement> & {
    /** The entries that belong in the bar. */
    entries: readonly NavEntry[];
    pathname: string;
};

let { entries, pathname, ...rest }: Props = $props();

const current = $derived(currentEntry(entries, pathname));
</script>

<nav {...rest} class="tab-bar" aria-label="Main">
    {#each entries as entry (entry.href)}
        <a
            class="tab-bar__tab"
            href={entry.href}
            aria-current={entry === current ? "page" : undefined}
        >
            <span class="tab-bar__pill">
                <NavIcon icon={entry.icon} size={22} />
            </span>
            {entry.label}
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
        inset: auto 0 0;
        z-index: 3;
        display: flex;
        justify-content: space-around;
        height: calc(var(--size-tab-bar) + env(safe-area-inset-bottom));
        padding: var(--space-2) var(--space-2) env(safe-area-inset-bottom);
        border-top: 1px solid var(--border);
        background: var(--surface);
    }

    .tab-bar__tab {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-1);
        min-width: var(--tab-bar-tab-width);
        color: var(--muted);
        font-size: var(--text-xs);
        font-weight: 600;
        text-decoration: none;

        &[aria-current="page"] {
            color: var(--text);
            font-weight: 700;
        }
    }

    .tab-bar__pill {
        display: flex;
        align-items: center;
        justify-content: center;
        width: var(--tab-bar-pill-width);
        height: var(--tab-bar-pill-height);
        border-radius: var(--radius-pill);
        transition: background-color var(--duration-fast) var(--ease-out);
    }

    .tab-bar__tab[aria-current="page"] .tab-bar__pill {
        background: var(--accent-strong);
    }

    @media (min-width: 700px) {
        .tab-bar {
            display: none;
        }
    }
}
</style>
