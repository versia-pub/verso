<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import type { Session } from "../session/state.svelte.ts";
import AccountActions from "./account-actions.svelte";
import Avatar from "./avatar.svelte";
import Button from "./button.svelte";
import { Menu, MenuContent, MenuItem, MenuSeparator } from "./menu/mod.ts";
import NavIcon from "./nav-icon.svelte";
import { nameOf } from "./status/name.ts";

type Props = HTMLAttributes<HTMLDivElement> & { session: Session };

let { session, ...rest }: Props = $props();

const { account } = $derived(session);
const acct = $derived(account?.acct ?? session.current?.acct ?? "");
const name = $derived(account === undefined ? acct : nameOf(account));
const detail = $derived(
    session.accounts.length > 1 ? `@${acct} · ${session.accounts.length} accounts` : `@${acct}`,
);
</script>

<div {...rest} class="account-menu">
    {#if session.signedIn}
        <Menu>
            {#snippet children(trigger)}
                <button {...trigger} type="button" class="account-menu__button">
                    <Avatar {name} src={account?.avatar_static} />
                    <span class="account-menu__text">
                        <span class="account-menu__name">{name}</span>
                        <span class="account-menu__acct">{detail}</span>
                    </span>
                    <NavIcon icon="chevrons" size={16} />
                </button>

                <MenuContent placement="above" aria-label="Account">
                    <MenuItem href="/@{acct}">
                        <NavIcon icon="user" />
                        Your profile
                    </MenuItem>
                    <MenuSeparator />
                    <AccountActions {session} />
                </MenuContent>
            {/snippet}
        </Menu>
    {:else}
        <Button variant="soft" onclick={() => session.login(location.pathname + location.search)}>
            Log in
        </Button>
    {/if}
</div>

<style>
@layer components {
    .account-menu {
        --account-menu-hover-fill: color-mix(in oklab, var(--surface) 92%, var(--text));
        display: grid;
    }

    /* Wider than the button by its padding and border, so its rows line up with the button's edges. */
    @supports (anchor-name: --x) {
        .account-menu :global(.popover-menu) {
            --popover-outset: calc(var(--space-2) + 1px);
            --popover-width: calc(anchor-size(width) + 2 * var(--popover-outset));
            /* Physical, like the `left` that places it. */
            margin-left: calc(-1 * var(--popover-outset));
        }
    }

    .account-menu__button {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-width: 0;
        min-height: var(--size-target);
        padding: var(--space-2);
        border: 1px solid var(--border);
        border-radius: var(--radius-xl);
        background: var(--surface);
        color: var(--text);
        text-align: start;
        transition: background-color var(--duration-fast) var(--ease-out);
    }

    .account-menu__text {
        flex: 1;
        min-width: 0;
    }

    .account-menu__name {
        display: block;
        overflow: hidden;
        font-family: var(--font-display);
        white-space: nowrap;
        text-overflow: ellipsis;
        font-weight: 600;
    }

    .account-menu__acct {
        display: block;
        overflow: hidden;
        color: var(--muted);
        white-space: nowrap;
        text-overflow: ellipsis;
        font-size: var(--text-sm);
    }

    .account-menu__button[aria-expanded="true"] {
        background: var(--account-menu-hover-fill);
    }

    @media (hover: hover) {
        .account-menu__button:hover {
            background: var(--account-menu-hover-fill);
        }
    }

    .account-menu__button:active {
        background: color-mix(in oklab, var(--surface) 88%, var(--text));
    }
}
</style>
