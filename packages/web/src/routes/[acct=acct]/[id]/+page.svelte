<script lang="ts">
import { page } from "$app/state";
import ThreadPage from "../../../lib/features/thread/thread-page.svelte";
</script>

<ThreadPage id={page.params.id ?? ""} />
