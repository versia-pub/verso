<script lang="ts">
import { onMount } from "svelte";
import { goto } from "$app/navigation";
import { useApp } from "../../lib/ui/app-context.ts";

const app = useApp();

// The composer is a dialog over the page, so this address only opens it, over Home.
onMount(async () => {
    await goto("/", { replace: true });
    if (app.session.signedIn) app.composer.open();
});
</script>

<svelte:head>
    <title>New post - Verso</title>
</svelte:head>
