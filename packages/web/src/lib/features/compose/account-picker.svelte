<script lang="ts">
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import type { Session } from "../../session/state.svelte.ts";
import Avatar from "../../ui/avatar.svelte";
import { Menu, MenuContent, MenuItem } from "../../ui/menu/mod.ts";

type Props = {
    session: Session;
    /** The id of the account that posts. */
    value: string;
    /** Called with the id of the account the viewer picks. */
    onChange: (id: string) => void;
    /** Stops a change, for while the post is being sent. */
    disabled?: boolean;
};

let { session, value, onChange, disabled = false }: Props = $props();

const acct = $derived(session.accounts.find((account) => account.id === value)?.acct ?? "");

// Only the current account's details are known, so the others show a letter.
const avatarOf = (accountId: string): string | undefined =>
    accountId === session.currentId ? session.account?.avatar_static : undefined;
</script>

{#if session.accounts.length > 1}
    <Menu>
        {#snippet children(trigger)}
            <button
                {...trigger}
                type="button"
                class="account-picker__button"
                aria-label="Posting as @{acct}, change account"
                {disabled}
            >
                <Avatar name={acct} src={avatarOf(value)} size={32} />
                <span class="account-picker__acct visually-hidden-narrow">@{acct}</span>
                <ChevronDown size={16} aria-hidden="true" />
            </button>

            <MenuContent
                placement="below"
                aria-label="Post as"
                style="position-try-fallbacks: flip-inline"
            >
                {#each session.accounts as account (account.id)}
                    <MenuItem checked={account.id === value} onclick={() => onChange(account.id)}>
                        <Avatar name={account.acct} src={avatarOf(account.id)} size={28} />
                        <span class="account-picker__name">@{account.acct}</span>
                    </MenuItem>
                {/each}
            </MenuContent>
        {/snippet}
    </Menu>
{:else}
    <span class="account-picker__static">
    <Avatar name={acct} src={avatarOf(value)} size={32} />
    <span
        class="account-picker__acct"><span class="visually-hidden">Posting as </span>@{acct}</span>
</span>
{/if}

<style>
@layer components {
    .account-picker__button,
    .account-picker__static {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
        max-width: 100%;
        min-height: var(--size-target);
        font-size: var(--text-meta);
        font-weight: 600;
    }

    .account-picker__button {
        padding: 0 var(--space-3) 0 var(--space-2);
        border-radius: var(--radius-md);
        color: var(--text);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:not(:disabled):active {
            scale: var(--scale-press);
        }
    }

    .account-picker__static {
        color: var(--muted);
    }

    .account-picker__acct,
    .account-picker__name {
        min-width: 0;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
    }

    @media (hover: hover) {
        .account-picker__button:not(:disabled):hover {
            background: var(--soft);
        }
    }

    .account-picker__button:not(:disabled):focus-visible {
        background: var(--soft);
    }

    /* The handle is in the button's name and in the list. */
    @media (width < 43.75em) {
        .account-picker__button {
            padding-inline: var(--space-2);
        }
    }
}
</style>
