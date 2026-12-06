<script lang="ts">
import { onMount } from "svelte";
import type { CredentialAccount } from "../lib/api/mod.ts";
import {
    currentAccount,
    listAccounts,
    type StoredAccount,
    switchTo,
} from "../lib/session/accounts.ts";
import { browserContext } from "../lib/session/browser.ts";
import { startLogin } from "../lib/session/login.ts";
import { logout, restore } from "../lib/session/session.ts";

const context = browserContext();

let loading = $state(true);
let account = $state.raw<CredentialAccount>();
let others = $state.raw<readonly StoredAccount[]>([]);
let error = $state<string>();

/** Runs `action`, shows what it throws, and reads the session again. */
const act = async (action: () => Promise<void> | void): Promise<void> => {
    error = undefined;
    try {
        await action();
    } catch (thrown) {
        error = thrown instanceof Error ? thrown.message : String(thrown);
    }

    try {
        account = await restore(context);
    } catch (thrown) {
        account = undefined;
        error = thrown instanceof Error ? thrown.message : String(thrown);
    }

    const currentId = currentAccount(context)?.id;
    others = listAccounts(context).filter(({ id }) => id !== currentId);
    loading = false;
};

/** Sends the user to log in. The session isn't read again, as the page is about to unload. */
const login = async (): Promise<void> => {
    error = undefined;
    try {
        location.assign(await startLogin(context, location.pathname + location.search));
    } catch (thrown) {
        error = thrown instanceof Error ? thrown.message : String(thrown);
    }
};

onMount(() => act(() => {}));
</script>

<svelte:head>
    <title>Verso</title>
</svelte:head>

<main>
    <h1>Verso</h1>

    {#if error !== undefined}
        <p role="alert">{error}</p>
    {/if}

    {#if loading}
        <p>Loading</p>
    {:else}
        {#if account !== undefined}
            <p>Signed in as {account.display_name} <span>@{account.acct}</span></p>
        {:else}
            <p>You aren't signed in.</p>
        {/if}

        {#if others.length > 0}
            <h2 id="other-accounts">Other accounts</h2>
            <ul aria-labelledby="other-accounts">
                {#each others as other (other.id)}
                    <li>
                        @{other.acct}
                        <button type="button" onclick={() => act(() => switchTo(context, other.id))}>
                            Switch to @{other.acct}
                        </button>
                    </li>
                {/each}
            </ul>
        {/if}

        <button type="button" onclick={login}>Log in</button>
        {#if account !== undefined}
            {@const { id } = account}
            <button type="button" onclick={() => act(() => logout(context, id))}>Log out</button>
        {/if}
    {/if}
</main>
