<script lang="ts">
import type { LucideIcon } from "@lucide/svelte";
import { useApp } from "./app-context.ts";
import Button from "./button.svelte";
import EmptyState from "./empty-state.svelte";

type Props = {
    icon: LucideIcon;
    title: string;
    /** Whether it may exist for someone else, so a visitor is offered a login. */
    restricted?: boolean;
};

let { icon, title, restricted = false }: Props = $props();

const { session } = useApp();
const login = $derived(restricted && !session.signedIn);
const hint = $derived(
    login
        ? "It doesn't exist, or you need to log in to see it."
        : restricted
        ? "It doesn't exist, or you can't see it."
        : "There's nothing at this address.",
);
</script>

<EmptyState {icon} {title} {hint}>
    {#if login}
        <Button variant="strong" onclick={() => session.login()}>Log in</Button>
    {:else}
        <Button variant="strong" href="/">Back to Home</Button>
    {/if}
</EmptyState>
