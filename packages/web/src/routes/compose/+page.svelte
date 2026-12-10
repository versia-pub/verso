<script lang="ts">
import { goto } from "$app/navigation";
import { useApp } from "../../lib/ui/app-context.ts";

const app = useApp();

let left = false;

const leave = async (): Promise<void> => {
    await goto("/", { replace: true });
    if (app.session.signedIn) app.composer.open();
};

// The composer is a dialog over the page, so this address only opens it, over Home. Until the
// session has loaded, the viewer looks signed out.
$effect(() => {
    if (left || (app.session.loading && !app.session.signedIn)) return;

    left = true;
    void leave();
});
</script>

<svelte:head>
    <title>New post - Verso</title>
</svelte:head>
