<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import type { Session } from "../session/state.svelte.ts";
import AccountActions from "./account-actions.svelte";
import Avatar from "./avatar.svelte";
import Button from "./button.svelte";
import NavIcon from "./nav-icon.svelte";
import PopoverMenu from "./popover-menu.svelte";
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
        <button type="button" class="account-menu__button" popovertarget="account-menu-popover">
            <Avatar {name} src={account?.avatar_static} />
            <span class="account-menu__text">
                <span class="account-menu__name">{name}</span>
                <span class="account-menu__acct">{detail}</span>
            </span>
            <NavIcon icon="chevrons" size={18} />
        </button>

        <PopoverMenu id="account-menu-popover" anchor="--account-menu" placement="above">
            <AccountActions {session} />
        </PopoverMenu>
    {:else}
        <Button variant="soft" onclick={() => session.login(location.pathname + location.search)}>
            Log in
        </Button>
    {/if}
</div>

<style>
@layer components {
    .account-menu {
        display: grid;
    }

    .account-menu__button {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-width: 0;
        min-height: var(--size-target);
        padding: var(--space-2);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        background: var(--surface);
        color: var(--text);
        text-align: start;
        anchor-name: --account-menu;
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
        font-weight: 700;
    }

    .account-menu__acct {
        display: block;
        overflow: hidden;
        color: var(--muted);
        white-space: nowrap;
        text-overflow: ellipsis;
        font-size: var(--text-sm);
    }

    @media (hover: hover) {
        .account-menu__button:hover {
            background: var(--soft);
        }
    }
}
</style>
