<script lang="ts">
import FileX from "@lucide/svelte/icons/file-x";
import { page } from "$app/state";
import { usePageTopBar } from "../lib/app/page-top-bar.svelte.ts";
import ErrorState from "../lib/ui/error-state.svelte";
import NotFound from "../lib/ui/not-found.svelte";
import PagePanel from "../lib/ui/page-panel.svelte";

const missing = $derived(page.status === 404);
const title = $derived(missing ? "Page not found" : "Couldn’t load the page");

usePageTopBar(() => ({ title }));
</script>

<PagePanel {title} back={{ href: "/", label: "Back", history: true }}>
    {#if missing}
        <NotFound icon={FileX} {title} />
    {:else}
        <ErrorState message="{title}." action="Reload" onretry={() => location.reload()} />
    {/if}
</PagePanel>
