<script lang="ts">
import LogIn from "@lucide/svelte/icons/log-in";
import { useApp } from "./app-context.ts";
import Button from "./button.svelte";
import EmptyState from "./empty-state.svelte";

type Props = {
    title: string;
    hint?: string;
};

let { title, hint }: Props = $props();

const { session } = useApp();
</script>

<EmptyState icon={LogIn} {title} {hint}>
    <Button variant="strong" onclick={() => session.login()}>Log in</Button>
</EmptyState>
