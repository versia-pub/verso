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
                <button
                    {...trigger}
                    type="button"
                    class="account-menu__button"
                    title={name}
                >
                    <Avatar {name} src={account?.avatar_static} />
                    <span class="account-menu__text visually-hidden-icons">
                        <span class="account-menu__name truncate">{name}</span>
                        <span class="account-menu__acct truncate">{detail}</span>
                    </span>
                    <NavIcon icon="chevrons" size={16} />
                </button>

                <MenuContent placement="above" aria-label="Account">
                    <MenuItem href="/@{acct}">
                        <NavIcon icon="user" size={16} />
                        Your profile
                    </MenuItem>
                    <MenuSeparator />
                    <AccountActions {session} />
                </MenuContent>
            {/snippet}
        </Menu>
    {:else}
        <Button class="account-menu__login" variant="strong" onclick={() => session.login()}>
            Log in
        </Button>
    {/if}
</div>

<style>
@layer components {
    .account-menu {
        display: grid;
    }

    .account-menu :global(.account-menu__login) {
        min-height: var(--size-touch);
        border-radius: var(--side-nav-round);
    }

    /* Wider than the button by its padding and border, so its rows line up with the button's edges. */
    @supports (anchor-name: --x) {
        .account-menu :global(.popover-menu) {
            --popover-outset: calc(var(--space-1) + var(--line));
            --popover-width: calc(anchor-size(width) + 2 * var(--popover-outset));
            /* Physical, like the `left` that places it. */
            margin-left: calc(-1 * var(--popover-outset));
        }
    }

    .account-menu__button {
        --edge: var(--border);

        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
        min-height: var(--size-row);
        padding-block: 0;
        /* The border counts towards the side nav's inset. */
        padding-inline: calc(var(--side-nav-inset) - var(--line))
            calc(var(--space-3) - var(--line));
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--side-nav-round);
        background: linear-gradient(var(--button-tint), var(--button-tint)), var(--surface);
        color: var(--text);
        text-align: start;
        transition: --button-tint var(--duration-fast) var(--ease-out);
    }

    .account-menu__button :global(.avatar) {
        --avatar-size: var(--side-nav-lead);
    }

    .account-menu__text {
        flex: 1;
        min-width: 0;
    }

    .account-menu__name {
        display: block;
    }

    /* Keeps the `@` in front in right-to-left languages. */
    .account-menu__acct {
        display: block;
        width: fit-content;
        max-width: 100%;
        color: var(--muted);
        direction: ltr;
        unicode-bidi: isolate;
    }

    @media (43.75em <= width < 61.25em) {
        .account-menu__button {
            position: relative;
            justify-content: center;
            width: var(--size-touch);
            min-height: var(--size-touch);
            margin-inline: auto;
            padding: 0;
            border-radius: var(--radius-md);
        }

        .account-menu__button > :global(.lucide) {
            display: none;
        }

        .account-menu :global(.account-menu__login) {
            --button-padding: 0px;

            border-radius: var(--radius-md);
        }

        .account-menu :global(.popover-menu) {
            --popover-width: 19rem;

            margin-left: 0;
        }
    }

    .account-menu__button[aria-expanded="true"] {
        --button-tint: var(--hover);
    }

    @media (hover: hover) {
        .account-menu__button:hover {
            --button-tint: var(--hover);
        }
    }

    .account-menu__button:active {
        --button-tint: var(--press);
    }
}
</style>
