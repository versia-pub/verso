<script lang="ts" module>
import type { TopBarAction } from "./app-context.ts";

/**
 * What the bar shows: a title, with a link back for a page that belongs to another, a switcher, or
 * the search field of the results.
 */
export type TopBarContent =
    | {
        readonly title: string;
        /** Puts a link back in place of the menu button. */
        readonly back?: {
            readonly href: string;
            readonly label: string;
            readonly history?: boolean;
        };
        /** At the end, on a page with the menu button. */
        readonly action?: TopBarAction;
        readonly timeline?: never;
        readonly search?: never;
        readonly results?: never;
    }
    | {
        /** The href of the timeline the switcher says. */
        readonly timeline: string;
        /** Puts the search button at the end. */
        readonly search?: boolean;
        readonly action?: never;
        readonly title?: never;
        readonly back?: never;
        readonly results?: never;
    }
    | {
        /** The search field takes the whole bar. */
        readonly results: true;
        readonly action?: never;
        readonly title?: never;
        readonly back?: never;
        readonly timeline?: never;
        readonly search?: never;
    };
</script>

<script lang="ts">
import LogIn from "@lucide/svelte/icons/log-in";
import Plus from "@lucide/svelte/icons/plus";
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import { backTakesHistory } from "../app/back.ts";
import { currentEntry, type NavEntry } from "../routes/nav.ts";
import type { Session } from "../session/state.svelte.ts";
import AccountActions from "./account-actions.svelte";
import Avatar from "./avatar.svelte";
import Button from "./button.svelte";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "./menu/mod.ts";
import NavIcon from "./nav-icon.svelte";
import { nameOf } from "./status/name.ts";
import TimelineSwitcher from "./timeline-switcher.svelte";

type Props = HTMLAttributes<HTMLElement> & {
    session: Session;
    /** The entries behind the menu button, which visitors don't get. */
    entries: readonly NavEntry[];
    content: TopBarContent;
    pathname: string;
    /** The search button and its field, for content that has them. */
    search?: Snippet;
};

let { session, entries, content, pathname, search, ...rest }: Props = $props();

const back = $derived(content.back);
const action = $derived(content.action);
const visitor = $derived(!session.expectsSignedIn);
const searches = $derived(content.search === true || content.results === true);

const name = $derived(
    session.account === undefined ? session.current?.acct : nameOf(session.account),
);
const current = $derived(currentEntry(entries, pathname));

const goBack = (event: MouseEvent): void => {
    if (
        back?.history !== true ||
        !backTakesHistory(event, globalThis.navigation?.currentEntry?.index)
    ) {
        return;
    }

    event.preventDefault();
    history.back();
};
</script>

{#snippet heading()}
    {#if content.timeline === undefined}
        <p class="title top-bar__title truncate">{content.title}</p>
    {:else}
        <div class="top-bar__switcher">
    <TimelineSwitcher current={content.timeline} />
</div>
    {/if}
{/snippet}

<header
    {...rest}
    class={[
        "top-bar",
        content.timeline !== undefined && "top-bar--switcher",
        visitor && "top-bar--visitor",
        searches && "top-bar--search",
        back !== undefined && "top-bar--back",
        action !== undefined && !visitor && back === undefined && "top-bar--action",
    ]}
>
    {#if back !== undefined}
        <Button
            variant="icon"
            class="top-bar__button top-bar__back"
            href={back.href}
            aria-label={back.label}
            onclick={goBack}
        >
            <NavIcon icon="arrow-left" size={24} />
        </Button>
    {/if}
    {#if visitor}
        {@render heading()}
        {#if searches}
            {@render search?.()}
        {/if}
        <Button size="small" class="top-bar__login" aria-label="Log in" onclick={() => session.login()}>
            <LogIn size={20} aria-hidden="true" />
            <span class="top-bar__login-text">Log in</span>
        </Button>
    {:else if back !== undefined}
        {@render heading()}
    {:else}
        <Menu>
            <MenuTrigger variant="icon" class="top-bar__button" aria-label="Menu">
                {#if name !== undefined}
                    <Avatar {name} src={session.account?.avatar_static} />
                {:else}
                    <NavIcon icon="menu" size={24} />
                {/if}
            </MenuTrigger>
            {@render heading()}

            <MenuContent placement="below" aria-label="Menu">
                {#each entries as entry (entry.href)}
                    <MenuItem
                        href={entry.href}
                        aria-current={entry === current ? "page" : undefined}
                    >
                        <NavIcon icon={entry.icon} />
                        {entry.label}
                    </MenuItem>
                {/each}
                {#if !session.loading}
                    {#if entries.length > 0}
                        <MenuSeparator />
                    {/if}
                    <AccountActions {session} />
                {/if}
            </MenuContent>
        </Menu>
        {#if action !== undefined}
            <Button
                variant="icon"
                class="top-bar__button top-bar__action"
                aria-label={action.label}
                onclick={action.onclick}
            >
                <Plus size={24} aria-hidden="true" />
            </Button>
        {/if}
        <!-- One place for the timeline and the results, so that the field stays between them. -->
        {#if searches}
            {@render search?.()}
        {/if}
    {/if}
</header>

<style>
@layer components {
    .top-bar {
        position: sticky;
        top: 0;
        -webkit-touch-callout: none;
        user-select: none;
        z-index: 3;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-height: var(--size-top-bar);
        padding: env(safe-area-inset-top) var(--space-3) 0;
        background: var(--bg);
        /* Not a border, so it covers the sheet's top border instead of moving the sheet down. */
        box-shadow: 0 1px var(--border);

        /* Forced colours drop shadows. */
        @media (forced-colors: active) {
            margin-block-end: -1px;
            border-block-end: 1px solid;
        }
    }

    .top-bar :global(.top-bar__button) {
        color: var(--text);
        --avatar-size: calc(var(--size-target) - var(--space-2));
    }

    /* Puts the arrow's stroke, 4px inside its 24px box, on the posts' edge. */
    .top-bar :global(.top-bar__back) {
        position: relative;
        inset-inline-start: calc(
            var(--space-4) - var(--space-3) - (var(--size-target) - 24px) / 2 - 4px
        );

        /* Inset, since the button ends too near the screen's edge for the ring. */
        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }
    }

    .top-bar__title {
        flex: 1;
        min-inline-size: 0;
        text-align: center;
    }

    .top-bar__switcher {
        display: flex;
        flex: 1 1 auto;
        justify-content: center;
        min-inline-size: 0;
    }

    /* Large text takes the balancing space and caps the gaps before the timeline's name wraps. */
    .top-bar.top-bar--switcher {
        gap: min(var(--space-2), 8px);
        padding-inline: min(var(--space-3), 12px);

        &::after {
            flex: 0 1000 var(--size-target);
            width: auto;
        }
    }

    .top-bar--switcher :global(.timeline-switcher) {
        padding-inline: min(var(--space-1), 4px);
    }

    /* Balances the menu button, so the title is centred. */
    .top-bar::after {
        flex: none;
        width: var(--size-target);
        content: "";
    }

    /* The button is as wide as the menu's, and balances it instead. */
    .top-bar--action::after {
        content: none;
    }

    /* A container, as the text size can leave too little room without the viewport changing. */
    .top-bar.top-bar--visitor {
        container-type: inline-size;
        /* The posts' inset, capped like the gap so large text leaves room for the page's name. */
        gap: min(var(--space-2), 8px);
        padding-inline: min(var(--post-inset), 16px);

        &::after {
            content: none;
        }

        &.top-bar--switcher {
            /* Less the switcher's own padding, so its label is on the posts' edge. */
            padding-inline-start: calc(min(var(--post-inset), 16px) - min(var(--space-1), 4px));
        }

        &.top-bar--back {
            /* What Back's offset counts from. */
            padding-inline-start: var(--space-3);
        }

        & .top-bar__title {
            text-align: start;
        }

        & .top-bar__switcher {
            justify-content: flex-start;
        }
    }

    .top-bar :global(.top-bar__login) {
        flex: none;
        white-space: nowrap;

        & :global(svg) {
            display: none;
        }
    }
    @container (width < 13rem) {
        .top-bar :global(.top-bar__login) {
            --button-padding: 0;

            width: 36px;
            height: 36px;

            & :global(svg) {
                display: block;
            }
        }

        .top-bar__login-text {
            display: none;
        }
    }

    /* The search button is what balances the menu button. */
    .top-bar.top-bar--search::after {
        content: none;
    }

    /* The open field covers the rest of the bar. */
    .top-bar:has(:global(.search-bar--open)) > :global(:not(.search-bar, [popover])) {
        opacity: 0;
        visibility: hidden;
    }

    /* Replaces the transitions of the buttons, so theirs are listed too. */
    .top-bar:has(:global(.search-bar--moves)) > :global(:not(.search-bar, [popover])) {
        transition:
            opacity var(--duration-travel) var(--ease-out),
            visibility var(--duration-travel),
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);
    }

    @media (width >= 43.75em) {
        .top-bar {
            display: none;
        }
    }
}
</style>
