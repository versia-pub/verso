<script lang="ts" module>
/** What the bar shows: a title, with a link back for a page that belongs to another, or a switcher. */
export type TopBarContent =
    | {
        readonly title: string;
        /** Puts a link back in place of the menu button. */
        readonly back?: {
            readonly href: string;
            readonly label: string;
            readonly history?: boolean;
        };
        readonly timeline?: never;
    }
    | {
        /** The href of the timeline the switcher says. */
        readonly timeline: string;
        readonly title?: never;
        readonly back?: never;
    };
</script>

<script lang="ts">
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
    /** The entries behind the menu button. */
    entries: readonly NavEntry[];
    content: TopBarContent;
    pathname: string;
};

let { session, entries, content, pathname, ...rest }: Props = $props();

const back = $derived(content.back);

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
        <p class="top-bar__title">{content.title}</p>
    {:else}
        <div class="top-bar__switcher">
    <TimelineSwitcher current={content.timeline} />
</div>
    {/if}
{/snippet}

<header
    {...rest}
    class={["top-bar", content.timeline !== undefined && "top-bar--switcher"]}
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
        margin: 0;
        overflow: hidden;
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
        line-height: var(--leading-tight);
        text-align: center;
        text-overflow: ellipsis;
        white-space: nowrap;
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

    @media (width >= 43.75em) {
        .top-bar {
            display: none;
        }
    }
}
</style>
