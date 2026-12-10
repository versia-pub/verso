<script lang="ts">
import { onMount } from "svelte";
import { goto } from "$app/navigation";
import { messageOf } from "../../../lib/errors.ts";
import { browserContext } from "../../../lib/session/browser.ts";
import { finishLogin } from "../../../lib/session/login.ts";

let error = $state<string>();

onMount(async () => {
    try {
        const returnTo = await finishLogin(browserContext(), location.href);
        await goto(returnTo, { replace: true });
    } catch (thrown) {
        error = messageOf(thrown);
    }
});
</script>

<svelte:head>
    <title>Logging in - Verso</title>
</svelte:head>

<main class="callback">
    <h1 class="callback__title">Logging in</h1>

    {#if error !== undefined}
        <p role="alert">{error}</p>
        <a href="/">Back to the home page</a>
    {:else}
        <p>Please wait.</p>
    {/if}
</main>

<style>
@layer components {
    .callback {
        max-width: 36rem;
        margin-inline: auto;
        padding: var(--space-6) var(--space-4);
    }

    .callback__title {
        margin: 0 0 var(--space-3);
        font-size: var(--text-2xl);
        letter-spacing: var(--tracking-heading);
    }
}
</style>
