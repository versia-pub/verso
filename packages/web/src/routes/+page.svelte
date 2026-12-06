<script lang="ts">
import { useApp } from "../lib/ui/app-context.ts";
import Button from "../lib/ui/button.svelte";
import Sheet from "../lib/ui/sheet.svelte";

const app = useApp();
const { session } = app;

const title = $derived(
    !session.signedIn && !session.loading ? `Welcome to ${app.instance?.title ?? "Verso"}` : "Home",
);
</script>

<svelte:head>
    <title>Home - Verso</title>
</svelte:head>

<Sheet {title} aria-busy={session.loading}>
    {#if session.loading}
        <p>Loading</p>
    {:else if session.signedIn}
        <p>Your timeline will appear here.</p>
    {:else}
        <p>Log in to read and post.</p>
        <Button variant="soft" onclick={() => session.login(location.pathname + location.search)}>Log in</Button>
    {/if}
</Sheet>
