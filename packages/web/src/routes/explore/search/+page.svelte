<script lang="ts">
import { page } from "$app/state";
import { tabOf } from "../../../lib/features/search/query.ts";
import SearchPage from "../../../lib/features/search/search-page.svelte";

const q = $derived(page.url.searchParams.get("q")?.trim() ?? "");
const tab = $derived(tabOf(page.url.searchParams.get("type")));
</script>

<SearchPage {q} {tab} />
