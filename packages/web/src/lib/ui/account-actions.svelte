<script lang="ts">
import LogIn from "@lucide/svelte/icons/log-in";
import LogOut from "@lucide/svelte/icons/log-out";
import UserPlus from "@lucide/svelte/icons/user-plus";
import type { Session } from "../session/state.svelte.ts";
import Avatar from "./avatar.svelte";
import { MenuItem } from "./menu/mod.ts";

type Props = { session: Session };

let { session }: Props = $props();

const others = $derived(session.accounts.filter(({ id }) => id !== session.currentId));
const returnTo = (): string => location.pathname + location.search;
</script>

    {#each others as other (other.id)}
            <MenuItem
    aria-disabled={session.pending}
    onclick={() => {
                    if (!session.pending) session.switchTo(other.id);
                }}
>
                <Avatar name={other.acct} size={28} />
                Switch to @{other.acct}
            </MenuItem>
    {/each}

    {#if session.currentId !== undefined}
        {@const id = session.currentId}
            <MenuItem
    onclick={() => session.login(returnTo())}
>
                <UserPlus size={20} aria-hidden="true" />
                Add account
            </MenuItem>
            <MenuItem
    danger
    aria-disabled={session.pending}
    onclick={() => {
                    if (!session.pending) session.logout(id);
                }}
>
                <LogOut size={20} aria-hidden="true" />
                Log out
            </MenuItem>
    {:else}
            <MenuItem
    onclick={() => session.login(returnTo())}
>
                <LogIn size={20} aria-hidden="true" />
                Log in
            </MenuItem>
    {/if}
