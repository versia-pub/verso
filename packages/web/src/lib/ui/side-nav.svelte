<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import type { Instance } from "../api/mod.ts";
import { viewerLists } from "../features/lists/access.ts";
import { listHref } from "../features/lists/names.ts";
import { currentEntry, type NavEntry } from "../routes/nav.ts";
import type { Session } from "../session/state.svelte.ts";
import AccountMenu from "./account-menu.svelte";
import { useApp } from "./app-context.ts";
import BrandMark from "./brand-mark.svelte";
import Button from "./button.svelte";
import CountBadge from "./count-badge.svelte";
import { onNavClick } from "./nav-click.ts";
import NavIcon from "./nav-icon.svelte";
import ScrollFade from "./scroll-fade.svelte";
import SideNavLists from "./side-nav-lists.svelte";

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

const app = useApp();
const lists = $derived(viewerLists(app));
const onList = $derived(lists?.lists.some(({ id }) => listHref(id) === pathname) ?? false);
// An open list is current itself.
const current = $derived(onList ? undefined : currentEntry(entries, pathname));
const title = $derived(instance?.title ?? "Verso");
</script>

<header {...rest} class="side-nav">
    {#if menu === undefined}
        <div class="side-nav__brand">
            <BrandMark {instance} />
            <div class="side-nav__names">
                <p class="side-nav__title" {title}>
                    {title}
                </p>
                {#if instance !== undefined && instance.domain !== title}
                    <p class="side-nav__domain">{instance.domain}</p>
                {/if}
            </div>
        </div>
    {/if}

    <nav class="side-nav__nav" aria-label={menu === undefined ? "Main" : menuLabel}>
        <ScrollFade class="side-nav__scroll">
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
                            {#if entry.href === "/lists" && lists !== undefined}
                                <SideNavLists {lists} {pathname} {onrefresh} />
                            {/if}
                        </li>
                    {/each}
                </ul>
            {/if}
        </ScrollFade>
    </nav>

    <div class="side-nav__foot">
        {#if session.signedIn}
            <Button class="side-nav__new" onclick={onCompose}>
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
        --side-nav-width: 19rem;
        --side-nav-inset: var(--space-2);
        /* The server's icon, the links' icons and the avatar are centred in this width. */
        --side-nav-lead: var(--size-avatar-sm);
        position: sticky;
        -webkit-touch-callout: none;
        user-select: none;
        top: var(--space-5);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        /* Keeps the ends off the edges of the surface that the shell draws behind a backdrop. */
        padding-block: var(--space-3);
        min-width: 12.5rem;
        max-width: var(--side-nav-width);
        height: calc(100dvh - var(--space-5) - var(--app-shell-end, var(--space-5)));
    }

    .side-nav__brand {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding-inline: var(--side-nav-inset);
    }

    .side-nav__brand :global(.brand-mark) {
        width: var(--side-nav-lead);
        height: var(--side-nav-lead);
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
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        overflow: hidden;
        text-wrap: balance;
    }

    .side-nav__domain {
        color: var(--muted);
    }

    .side-nav__nav {
        display: flex;
        flex: 1 1 0;
        flex-direction: column;
        min-height: 0;
    }

    /* The padding leaves room for the focus ring, which the scroll container would clip. */
    .side-nav__nav :global(.side-nav__scroll) {
        min-height: 0;
        margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-2)) 0;
        padding: var(--space-2);
        scroll-padding-block-start: var(--space-2);

        /* Only where the fade shows that there's more. */
        @supports (animation-timeline: scroll()) {
            scrollbar-width: none;
        }
    }

    .side-nav__list {
        display: grid;
        gap: var(--space-1);
    }

    .side-nav :global(.side-nav__link) {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-height: var(--size-target);
        padding: 0 var(--side-nav-inset);
        border-radius: var(--radius-md);
        color: var(--text);
        text-decoration: none;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out);
    }

    .side-nav :global(:is(.side-nav__link, .side-nav__new) .lucide) {
        margin-inline: calc((var(--side-nav-lead) - var(--size-icon)) / 2);
    }

    .side-nav :global(.side-nav__link .lucide) {
        color: var(--muted);

        /* An icon with a colour of its own would keep it. */
        @media (forced-colors: active) {
            color: inherit;
        }
    }

    .side-nav :global(.side-nav__link:is([aria-current="page"], [aria-current="location"])) {
        background: var(--accent-soft);

        /* Forced colors drop the background. The focus ring is an outline too, so it wins. */
        @media (forced-colors: active) {
            &:not(:focus-visible) {
                outline: var(--line) solid Highlight;
                outline-offset: calc(-1 * var(--line));
            }
        }
    }

    .side-nav :global(.side-nav__link:is([aria-current="page"], [aria-current="location"]) .lucide) {
        --stroke: var(--stroke-icon-on);

        color: var(--link);
        fill: color-mix(in srgb, currentcolor 22%, transparent);

        @media (forced-colors: active) {
            color: inherit;
        }
    }

    .side-nav :global(.side-nav__badge) {
        margin-inline: auto var(--space-1);
    }

    .side-nav__foot {
        display: grid;
        flex: none;
        gap: var(--space-2);
    }

    .side-nav__foot :global(.side-nav__new) {
        --button-padding: var(--side-nav-inset);

        justify-content: start;
        min-height: var(--size-touch);
        border-radius: var(--radius-lg);

        /* The button's border there counts towards the inset. */
        @media (forced-colors: active) {
            --button-padding: calc(var(--side-nav-inset) - var(--line-strong));
        }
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
            background: color-mix(in oklab, var(--accent-soft) 94%, var(--text));
        }
    }

    .side-nav :global(.side-nav__link:active) {
        background: var(--press);
    }

    .side-nav :global(.side-nav__link:is([aria-current="page"], [aria-current="location"]):active) {
        background: var(--accent-strong);
    }
}
</style>
