<script lang="ts">
import Timeline from "../lib/features/timeline/timeline.svelte";
import { useApp } from "../lib/ui/app-context.ts";
import Button from "../lib/ui/button.svelte";
import Sheet from "../lib/ui/sheet.svelte";

const app = useApp();
const { session } = app;

const title = $derived(
    !session.signedIn && !session.loading ? `Welcome to ${app.instance?.title ?? "Verso"}` : "Home",
);
// The layout made the home feed, so this finds it. The store's feeds aren't reactive, so asking
// again can't loop.
const feed = $derived.by(() => {
    const { client, store } = app;
    if (client === undefined || store === undefined) return undefined;

    return store.feed("home", async (query) => (await client.timelines.home(query)).items);
});
</script>

<svelte:head>
    <title>Home - Verso</title>
</svelte:head>

<Sheet {title} aria-busy={session.loading}>
    {#if session.loading}
        <p>Loading</p>
    {:else if session.signedIn}
        {#if feed !== undefined && app.store !== undefined}
            {#key feed}
                <Timeline
                    {feed}
                    store={app.store}
                    domain={app.instance?.domain ?? location.host}
                    actions={app.actions}
                    toast={(message) => app.toasts.show(message)}
                />
            {/key}
        {:else}
            <p>Loading</p>
        {/if}
    {:else}
        <p>Log in to read and post.</p>
        <Button variant="soft" onclick={() => session.login(location.pathname + location.search)}>Log in</Button>
    {/if}
</Sheet>
