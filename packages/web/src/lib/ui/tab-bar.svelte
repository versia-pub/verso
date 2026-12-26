<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { currentEntry, type NavEntry } from "../routes/nav.ts";
import Avatar from "./avatar.svelte";
import CountBadge from "./count-badge.svelte";
import { onNavClick } from "./nav-click.ts";
import NavIcon from "./nav-icon.svelte";

type Props = HTMLAttributes<HTMLElement> & {
    /** The entries that belong in the bar. */
    entries: readonly NavEntry[];
    pathname: string;
    /** How many there are to count on the entries, by their `href`. Zero or none shows no badge. */
    badges?: Readonly<Record<string, number>>;
    /** Whose avatar the `user` entry is drawn with. */
    viewer?: { readonly name: string; readonly src?: string };
    /** Refreshes the page, if it can. A click on its link does that at the top. */
    onrefresh?: () => void;
};

let { entries, pathname, badges = {}, viewer, onrefresh, ...rest }: Props = $props();

const current = $derived(currentEntry(entries, pathname));
</script>

<nav {...rest} class="tab-bar" aria-label="Main">
    {#each entries as entry (entry.href)}
        {@const badge = badges[entry.href] ?? 0}
        <a
            class="tab-bar__tab"
            href={entry.href}
            onclick={(event) => onNavClick(event, entry, pathname, onrefresh)}
            aria-current={entry === current ? "page" : undefined}
        >
            <span class="tab-bar__pill">
                {#if entry.icon === "user" && viewer !== undefined}
                    <Avatar name={viewer.name} src={viewer.src} size={24} />
                {:else}
                    <NavIcon icon={entry.icon} size={24} />
                {/if}
                {#if badge > 0}
                    <CountBadge class="tab-bar__badge" count={badge} />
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
        --tab-bar-pill-height: var(--size-control-sm);
        position: fixed;
        -webkit-touch-callout: none;
        user-select: none;
        inset: auto 0 0;
        z-index: 3;
        display: flex;
        height: calc(var(--size-tab-bar) + env(safe-area-inset-bottom));
        padding: var(--space-2) var(--space-2) env(safe-area-inset-bottom);
        border-top: var(--line) solid var(--border);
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
        /* Large text must not make "Notifications" overlap its neighbours on a narrow phone. */
        font-size: min(var(--text-xs), 3.4vw);
        font-weight: 600;
        text-decoration: none;
        transition: color var(--duration-fast) var(--ease-out);

        &[aria-current="page"] {
            color: var(--text);
        }

        /* The pill draws the ring, since the screen edge cuts one around the tab. */
        &:focus-visible {
            outline: none;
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
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);
    }

    .tab-bar__tab:focus-visible .tab-bar__pill {
        outline: var(--focus-width) solid var(--focus-ring);
        outline-offset: var(--focus-offset);
    }

    /* Over the icon's top corner, and inside the pill's round end. */
    .tab-bar__pill :global(.tab-bar__badge) {
        position: absolute;
        inset-block-start: 1px;
        inset-inline-start: calc(50% + 0.5rem);
    }

    .tab-bar__tab[aria-current="page"] .tab-bar__pill {
        --count-badge-fill: var(--on-accent);
        --count-badge-text: var(--accent);

        background: var(--accent);
        color: var(--on-accent);

        /* Forced colors drop the background, so the border shows the state there. */
        @media (forced-colors: active) {
            border: var(--line) solid Highlight;
        }
    }

    @media (hover: hover) {
        .tab-bar__tab[aria-current="page"]:hover .tab-bar__pill {
            background: var(--accent-hover);
        }

        .tab-bar__tab:where(:not([aria-current="page"])):hover {
            color: var(--text);

            & .tab-bar__pill {
                background: var(--hover);
            }
        }
    }

    .tab-bar__tab:where(:not([aria-current="page"])):active {
        color: var(--text);

        & .tab-bar__pill {
            background: var(--press);
        }
    }

    .tab-bar__tab[aria-current="page"]:active .tab-bar__pill {
        background: var(--accent-press);
    }

    .tab-bar__tab:active .tab-bar__pill {
        scale: var(--scale-press);
    }

    @media (width >= 43.75em) {
        .tab-bar {
            display: none;
        }
    }
}
</style>
