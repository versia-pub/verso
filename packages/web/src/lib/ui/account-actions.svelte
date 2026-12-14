<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import type { Session } from "../session/state.svelte.ts";
import Avatar from "./avatar.svelte";
import { MenuItem } from "./menu/mod.ts";

type Props = HTMLAttributes<HTMLUListElement> & { session: Session };

let { session, ...rest }: Props = $props();

const others = $derived(session.accounts.filter(({ id }) => id !== session.currentId));
const returnTo = (): string => location.pathname + location.search;
</script>

<ul {...rest} class="account-actions">
    {#each others as other (other.id)}
        <li>
            <MenuItem
                aria-disabled={session.pending}
                onclick={() => {
                    if (!session.pending) session.switchTo(other.id);
                }}
            >
                <Avatar name={other.acct} size={28} />
                Switch to @{other.acct}
            </MenuItem>
        </li>
    {/each}

    {#if session.currentId !== undefined}
        {@const id = session.currentId}
        <li>
            <MenuItem
                onclick={() => session.login(returnTo())}
            >
                Add account
            </MenuItem>
        </li>
        <li>
            <MenuItem
                danger
                aria-disabled={session.pending}
                onclick={() => {
                    if (!session.pending) session.logout(id);
                }}
            >
                Log out
            </MenuItem>
        </li>
    {:else}
        <li>
            <MenuItem
                onclick={() => session.login(returnTo())}
            >
                Log in
            </MenuItem>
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
}
</style>
