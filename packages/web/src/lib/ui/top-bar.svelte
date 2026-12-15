<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { currentEntry, type NavEntry } from "../routes/nav.ts";
import type { Session } from "../session/state.svelte.ts";
import AccountActions from "./account-actions.svelte";
import Avatar from "./avatar.svelte";
import Button from "./button.svelte";
import NavIcon from "./nav-icon.svelte";
import PopoverMenu from "./popover-menu.svelte";
import { nameOf } from "./status/name.ts";

type Props = HTMLAttributes<HTMLElement> & {
    session: Session;
    /** The entries behind the menu button. */
    entries: readonly NavEntry[];
    /** What the bar says: the instance. */
    title: string;
    pathname: string;
};

let { session, entries, title, pathname, ...rest }: Props = $props();

const name = $derived(
    session.account === undefined ? session.current?.acct : nameOf(session.account),
);
const current = $derived(currentEntry(entries, pathname));
</script>

<header {...rest} class="top-bar">
    <Button
        variant="icon"
        class="top-bar__button"
        aria-label="Menu"
        popovertarget="top-bar-popover"
    >
        {#if name !== undefined}
            <Avatar {name} src={session.account?.avatar_static} />
        {:else}
            <NavIcon icon="menu" size={24} />
        {/if}
    </Button>
    <p class="top-bar__title">{title}</p>

    <PopoverMenu id="top-bar-popover" anchor="--top-bar-menu" placement="below">
        {#if entries.length > 0}
            <nav aria-label="More">
                <ul class="top-bar__list">
                    {#each entries as entry (entry.href)}
                        <li>
                            <a
                                class="top-bar__link"
                                href={entry.href}
                                aria-current={entry === current ? "page" : undefined}
                            >
                                <NavIcon icon={entry.icon} />
                                {entry.label}
                            </a>
                        </li>
                    {/each}
                </ul>
            </nav>
            <hr class="top-bar__rule" />
        {/if}
        {#if !session.loading}
            <AccountActions {session} />
        {/if}
    </PopoverMenu>
</header>

<style>
@layer components {
    .top-bar {
        position: sticky;
        top: 0;
        z-index: 3;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-height: var(--size-top-bar);
        padding: 0 var(--space-3);
        background: var(--bg);
    }

    .top-bar :global(.top-bar__button) {
        color: var(--text);
        --avatar-size: calc(var(--size-target) - var(--space-2));
        anchor-name: --top-bar-menu;
    }

    .top-bar__title {
        flex: 1;
        margin: 0;
        overflow-wrap: anywhere;
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
        line-height: var(--leading-tight);
        text-align: center;
        text-wrap: balance;
    }

    /* Balances the menu button, so the title is centred. */
    .top-bar::after {
        flex: none;
        width: var(--size-target);
        content: "";
    }

    .top-bar__list {
        display: grid;
        gap: var(--space-1);
    }

    .top-bar__link {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: var(--size-target);
        padding: 0 var(--space-3);
        border-radius: var(--radius-md);
        color: var(--text);
        font-weight: 500;
        text-decoration: none;
        transition: background-color var(--duration-fast) var(--ease-out);

        &[aria-current="page"] {
            background: var(--accent-soft);
            color: var(--current-text);
            font-weight: 600;
        }
    }

    .top-bar__rule {
        margin: var(--space-2) 0;
        border: 0;
        border-top: 1px solid var(--border);
    }

    @media (hover: hover) {
        .top-bar__link:hover {
            background: var(--soft);
        }

        .top-bar__link[aria-current="page"]:hover {
            background: var(--accent-soft);
        }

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
