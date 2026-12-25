<script lang="ts">
import { page } from "$app/state";
import ListPage from "../../../lib/features/lists/list-page.svelte";
</script>

<ListPage id={page.params.id ?? ""} />
