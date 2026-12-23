<script lang="ts">
import FileX from "@lucide/svelte/icons/file-x";
import { page } from "$app/state";
import { usePageTopBar } from "../lib/app/page-top-bar.svelte.ts";
import Button from "../lib/ui/button.svelte";
import EmptyState from "../lib/ui/empty-state.svelte";
import { failedEmpty } from "../lib/ui/empty.ts";
import NotFound from "../lib/ui/not-found.svelte";
import Sheet from "../lib/ui/sheet.svelte";

const missing = $derived(page.status === 404);
const title = $derived(missing ? "Page not found" : "Couldn't load the page");

usePageTopBar(() => ({ title }));
</script>

<svelte:head>
    <title>{title} - Verso</title>
</svelte:head>

<Sheet {title} hideTitle flush>
    {#if missing}
        <NotFound icon={FileX} {title} />
    {:else}
        <EmptyState {...failedEmpty(title)}>
            <Button variant="strong" onclick={() => location.reload()}>Reload</Button>
        </EmptyState>
    {/if}
</Sheet>
