<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import type { Instance } from "../api/mod.ts";
import { currentEntry, type NavEntry } from "../routes/nav.ts";
import type { Session } from "../session/state.svelte.ts";
import AccountMenu from "./account-menu.svelte";
import { brandIcon } from "./brand.ts";
import Button from "./button.svelte";
import CountBadge from "./count-badge.svelte";
import { onNavClick } from "./nav-click.ts";
import NavIcon from "./nav-icon.svelte";

type Props = HTMLAttributes<HTMLElement> & {
    session: Session;
    instance: Instance | undefined;
    /** The entries the viewer may see. */
    entries: readonly NavEntry[];
    pathname: string;
    /** How many there are to count on the entries, by their `href`. Zero or none shows no badge. */
    badges?: Readonly<Record<string, number>>;
    /** What the nav lists in place of the entries. Its links take the class `side-nav__link`. */
    menu?: Snippet;
    /** The name of the nav when it shows `menu`. */
    menuLabel?: string;
    /** Refreshes the page, if it can. A click on its link does that at the top. */
    onrefresh?: () => void;
    /** Called when the viewer asks for a new post. */
    onCompose: () => void;
};

let {
    session,
    instance,
    entries,
    pathname,
    badges = {},
    menu,
    menuLabel = "Main",
    onrefresh,
    onCompose,
    ...rest
}: Props = $props();

const current = $derived(currentEntry(entries, pathname));
const icon = $derived(instance === undefined ? undefined : brandIcon(instance.icon));
const title = $derived(instance?.title ?? "Verso");
// About what fits on one line of the column at the full size.
const longTitle = $derived(Array.from(title).length > 14);
</script>

<header {...rest} class="side-nav">
    {#if menu === undefined}
        <div class="side-nav__brand">
            {#if icon !== undefined}
                <img class="side-nav__logo" src={icon} alt="" />
            {:else}
                <span class="side-nav__logo side-nav__logo--letter" aria-hidden="true">
                    {Array.from(title)[0]?.toUpperCase()}
                </span>
            {/if}
            <div class="side-nav__names">
                <p class="side-nav__title" class:side-nav__title--long={longTitle} {title}>
                    {title}
                </p>
                {#if instance !== undefined && instance.domain !== title}
                    <p class="side-nav__domain">{instance.domain}</p>
                {/if}
            </div>
        </div>
    {/if}

    <nav class="side-nav__nav" aria-label={menu === undefined ? "Main" : menuLabel}>
        {#if menu !== undefined}
            {@render menu()}
        {:else}
        <ul class="side-nav__list">
            {#each entries as entry (entry.href)}
                {@const badge = badges[entry.href] ?? 0}
                <li>
                    <a
                        class="side-nav__link"
                        href={entry.href}
                        onclick={(event) => onNavClick(event, entry, pathname, onrefresh)}
                        aria-current={entry === current ? "page" : undefined}
                    >
                        <NavIcon icon={entry.icon} />
                        {entry.label}
                        {#if badge > 0}
                            <CountBadge class="side-nav__badge" count={badge} />
                            <span class="visually-hidden">({badge} unread)</span>
                        {/if}
                    </a>
                </li>
            {/each}
        </ul>
        {/if}
    </nav>

    <div class="side-nav__foot">
        {#if session.signedIn}
            <Button onclick={onCompose}>
                <NavIcon icon="pen" size={20} />
                New post
            </Button>
        {/if}
        {#if !session.loading}
            <AccountMenu {session} />
        {/if}
    </div>
</header>

<style>
@layer components {
    .side-nav {
        --side-nav-width: 15rem;
        /* One inset for the brand tile and the nav icons, so they share an edge. */
        --side-nav-inset: 0.875rem;
        position: sticky;
        -webkit-touch-callout: none;
        user-select: none;
        top: var(--space-5);
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
        /* Keeps the ends off the edges of the surface that the shell draws behind a backdrop. */
        padding-block: var(--space-3);
        min-width: 12.5rem;
        max-width: var(--side-nav-width);
        height: calc(100dvh - var(--space-5) - var(--app-shell-end, var(--space-5)));
    }

    .side-nav__brand {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: 0 var(--side-nav-inset) var(--space-4);
    }

    .side-nav__logo {
        flex: none;
        width: var(--size-avatar);
        height: var(--size-avatar);
        border-radius: var(--radius-md);
        object-fit: cover;
    }

    .side-nav__logo--letter {
        display: flex;
        align-items: center;
        justify-content: center;
        border: 1px solid var(--border);
        background: var(--surface);
        color: var(--text);
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
    }

    .side-nav__names {
        min-width: 0;
    }

    .side-nav__title,
    .side-nav__domain {
        margin: 0;
        overflow-wrap: anywhere;
    }

    .side-nav__title {
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
        line-height: var(--leading-tight);
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        overflow: hidden;
        text-wrap: balance;

        &.side-nav__title--long {
            font-size: var(--text-base);
        }
    }

    .side-nav__domain {
        color: var(--muted);
        font-size: var(--text-sm);
    }

    /* The padding leaves room for the focus ring, which the scroll container would clip. */
    .side-nav__nav {
        min-height: 0;
        margin: calc(-1 * var(--space-2));
        padding: var(--space-2);
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    .side-nav__list {
        display: grid;
        gap: var(--space-1);
    }

    .side-nav :global(.side-nav__link) {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: var(--size-target);
        padding: 0 var(--side-nav-inset);
        border-radius: var(--radius-md);
        color: var(--text);
        font-weight: 600;
        text-decoration: none;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out);
    }

    .side-nav :global(.side-nav__link:is([aria-current="page"], [aria-current="location"])) {
        --count-badge-fill: var(--on-accent);
        --count-badge-text: var(--accent);

        background: var(--accent);
        color: var(--on-accent);

        /* Forced colors drop the background, so the border shows the state there. */
        @media (forced-colors: active) {
            border: 1px solid Highlight;
        }
    }

    .side-nav :global(.side-nav__badge) {
        margin-inline-start: auto;
    }

    .side-nav__foot {
        display: grid;
        gap: var(--space-3);
        margin-top: auto;
        flex: none;
    }

    @media (width < 43.75em) {
        .side-nav {
            display: none;
        }
    }

    @media (hover: hover) {
        .side-nav :global(.side-nav__link:where(:not([aria-current="page"], [aria-current="location"])):hover) {
            background: var(--hover);
        }

        .side-nav :global(.side-nav__link:is([aria-current="page"], [aria-current="location"]):hover) {
            background: var(--accent-hover);
        }
    }

    .side-nav :global(.side-nav__link:active) {
        background: var(--press);
    }

    .side-nav :global(.side-nav__link:is([aria-current="page"], [aria-current="location"]):active) {
        background: var(--accent-press);
    }
}
</style>
