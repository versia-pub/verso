<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import Sheet from "./sheet.svelte";

type Props = HTMLAttributes<HTMLElement>;

let { ...rest }: Props = $props();
</script>

<Sheet {...rest} title="Notifications" level={2} quiet>
    <p class="notifications-panel__text">Recent notifications will appear here.</p>
    <a class="notifications-panel__all" href="/notifications">All notifications</a>
</Sheet>

<style>
@layer components {
    .notifications-panel__text {
        color: var(--muted);
    }

    /* A 44px hit area that takes no space, so the panel's padding stays even. */
    .notifications-panel__all {
        position: relative;

        &::after {
            content: "";
            position: absolute;
            inset: calc((1lh - var(--size-target)) / 2) 0;
        }
    }
}
</style>
