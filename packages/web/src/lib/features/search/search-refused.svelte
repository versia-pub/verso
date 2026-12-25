<script lang="ts">
import SearchX from "@lucide/svelte/icons/search-x";
import EmptyState from "../../ui/empty-state.svelte";

type Props = {
    /** Why the server refused the search. */
    message: string;
};

let { message }: Props = $props();
</script>

<EmptyState icon={SearchX} title="This search doesn't work" hint={message} />
