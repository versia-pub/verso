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

type Props = HTMLAttributes<HTMLElement> & {
    session: Session;
    /** The entries behind the menu button. */
    entries: readonly NavEntry[];
    /** What the bar says: the instance. */
    title: string;
    pathname: string;
    /** Puts a link back in place of the menu button, for a page that belongs to another. */
    back?: { readonly href: string; readonly label: string; readonly history?: boolean };
};

let { session, entries, title, pathname, back, ...rest }: Props = $props();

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
    <p class="top-bar__title">{title}</p>
{/snippet}

<header {...rest} class="top-bar">
    {#if back !== undefined}
        <Button
            variant="icon"
            class="top-bar__button"
            href={back.href}
            aria-label={back.label}
            onclick={goBack}
        >
            <NavIcon icon="chevron-left" size={24} />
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
    }

    .top-bar :global(.top-bar__button) {
        color: var(--text);
        --avatar-size: calc(var(--size-target) - var(--space-2));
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

    /* Balances the menu button, so the title is centred. */
    .top-bar::after {
        flex: none;
        width: var(--size-target);
        content: "";
    }

    @media (hover: hover) {
        /* `--soft` hardly shows on the bar's `--bg` in light mode. */
        .top-bar :global(.top-bar__button.button--icon):not([aria-expanded="true"]):hover {
            background: var(--border);
        }
    }

    @media (width >= 43.75em) {
        .top-bar {
            display: none;
        }
    }
}
</style>
