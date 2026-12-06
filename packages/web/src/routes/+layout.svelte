<script lang="ts">
import type { Snippet } from "svelte";

let { children }: { children: Snippet } = $props();

// Pages the server renders put their view here, until the app starts.
$effect(() => {
    document.querySelector("main.verso-view")?.remove();
});
</script>

{@render children()}
