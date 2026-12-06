<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import Sheet from "./sheet.svelte";

type Props = HTMLAttributes<HTMLElement>;

let { ...rest }: Props = $props();
</script>

<Sheet {...rest} title="Notifications" level={2}>
    <p class="notifications-panel__text">Recent notifications will appear here.</p>
    <a href="/notifications">All notifications</a>
</Sheet>

<style>
@layer components {
    .notifications-panel__text {
        color: var(--muted);
    }
}
</style>
