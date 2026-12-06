<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import type { Session } from "../session/state.svelte.ts";
import Avatar from "./avatar.svelte";

type Props = HTMLAttributes<HTMLUListElement> & { session: Session };

let { session, ...rest }: Props = $props();

const others = $derived(session.accounts.filter(({ id }) => id !== session.currentId));
const returnTo = (): string => location.pathname + location.search;
</script>

<ul {...rest} class="account-actions">
    {#each others as other (other.id)}
        <li>
            <button
                type="button"
                class="account-actions__item"
                aria-disabled={session.pending}
                onclick={() => {
                    if (!session.pending) session.switchTo(other.id);
                }}
            >
                <Avatar name={other.acct} size={28} />
                Switch to @{other.acct}
            </button>
        </li>
    {/each}

    {#if session.currentId !== undefined}
        {@const id = session.currentId}
        <li>
            <button
                type="button"
                class="account-actions__item"
                onclick={() => session.login(returnTo())}
            >
                Add account
            </button>
        </li>
        <li>
            <button
                type="button"
                class="account-actions__item account-actions__item--danger"
                aria-disabled={session.pending}
                onclick={() => {
                    if (!session.pending) session.logout(id);
                }}
            >
                Log out
            </button>
        </li>
    {:else}
        <li>
            <button
                type="button"
                class="account-actions__item"
                onclick={() => session.login(returnTo())}
            >
                Log in
            </button>
        </li>
    {/if}
</ul>

<style>
@layer components {
    .account-actions {
        display: grid;
        gap: var(--space-1);
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .account-actions__item {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        width: 100%;
        min-height: var(--size-target);
        padding: 0 var(--space-3);
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        font-weight: 600;
        text-align: start;
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);
    }

    .account-actions__item--danger {
        color: var(--danger);
    }

    .account-actions__item[aria-disabled="true"] {
        color: var(--muted);
        cursor: default;
    }

    @media (hover: hover) {
        .account-actions__item:not([aria-disabled="true"]):hover {
            background: var(--soft);
        }
    }
}
</style>
