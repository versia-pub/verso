<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import type { Session } from "../../session/state.svelte.ts";
import Avatar from "../../ui/avatar.svelte";
import PopoverMenu from "../../ui/popover-menu.svelte";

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

const id = $props.id();
const menuId = `${id}-menu`;
const anchor = `--account-picker-${id.replaceAll(/[^a-z0-9]/gi, "")}`;

const acct = $derived(session.accounts.find((account) => account.id === value)?.acct ?? "");

// Only the current account's details are known, so the others show a letter.
const avatarOf = (accountId: string): string | undefined =>
    accountId === session.currentId ? session.account?.avatar_static : undefined;

const focusSelected = (event: ToggleEvent & { currentTarget: HTMLElement }): void => {
    if (event.newState !== "open") return;

    event.currentTarget.querySelector<HTMLElement>('[aria-current="true"]')?.focus();
};
</script>

{#if session.accounts.length > 1}
    <button
    type="button"
    class="account-picker__button"
    popovertarget={menuId}
    aria-label="Posting as @{acct}, change account"
    {disabled}
    style:anchor-name={anchor}
>
    <Avatar name={acct} src={avatarOf(value)} size={32} />
    <span class="account-picker__acct">@{acct}</span>
    <ChevronDown size={16} aria-hidden="true" />
</button>

    <PopoverMenu
    id={menuId}
    {anchor}
    placement="below"
    aria-label="Post as"
    style="position-try-fallbacks: flip-inline"
    ontoggle={focusSelected}
>
    <ul class="account-picker__list">
            {#each session.accounts as account (account.id)}
                <li>
                    <button
                        type="button"
                        class="account-picker__item"
                        aria-current={account.id === value ? "true" : undefined}
                        onclick={() => onChange(account.id)}
                    >
                        <Avatar name={account.acct} src={avatarOf(account.id)} size={28} />
                        <span class="account-picker__name">@{account.acct}</span>
                        {#if account.id === value}
                            <Check size={18} aria-hidden="true" />
                        {/if}
                    </button>
                </li>
            {/each}
        </ul>
</PopoverMenu>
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
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:not(:disabled):active {
            scale: var(--scale-press);
        }

        &:disabled {
            opacity: var(--opacity-disabled);
            cursor: default;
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

    .account-picker__list {
        display: grid;
        gap: var(--space-1);
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .account-picker__item {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        width: 100%;
        min-height: var(--size-target);
        padding: var(--space-2) var(--space-3);
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        text-align: start;
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);

        &[aria-current="true"] {
            background: var(--accent-soft);
        }

        & .account-picker__name {
            flex: 1;
        }
    }

    @media (hover: hover) {
        .account-picker__button:not(:disabled):hover {
            background: var(--soft);
        }

        .account-picker__item:not([aria-current="true"]):hover {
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

            & .account-picker__acct {
                position: absolute;
                width: 1px;
                height: 1px;
                margin: -1px;
                padding: 0;
                overflow: hidden;
                clip-path: inset(50%);
                white-space: nowrap;
                border: 0;
            }
        }
    }
}
</style>
