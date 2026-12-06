<script lang="ts">
import { onMount } from "svelte";
import { goto } from "$app/navigation";
import { browserContext } from "../../../lib/session/browser.ts";
import { finishLogin } from "../../../lib/session/login.ts";

let error = $state<string>();

onMount(async () => {
    try {
        const returnTo = await finishLogin(browserContext(), location.href);
        await goto(returnTo, { replaceState: true });
    } catch (thrown) {
        error = thrown instanceof Error ? thrown.message : String(thrown);
    }
});
</script>

<svelte:head>
    <title>Logging in - Verso</title>
</svelte:head>

<main>
    <h1>Logging in</h1>

    {#if error !== undefined}
        <p role="alert">{error}</p>
        <a href="/">Back to the home page</a>
    {:else}
        <p>Please wait.</p>
    {/if}
</main>
