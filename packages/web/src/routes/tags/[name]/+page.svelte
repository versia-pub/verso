<script lang="ts">
import { page } from "$app/state";
import { usePageTopBar } from "../../../lib/app/page-top-bar.svelte.ts";
import TimelinePage from "../../../lib/features/timeline/timeline-page.svelte";
import type { TimelineKind } from "../../../lib/features/timeline/sources.ts";

const tag = $derived(page.params.name ?? "");
const timeline = $derived<TimelineKind>({ kind: "tag", tag });
const title = $derived(`#${tag}`);
usePageTopBar(() => ({ title }));
</script>

<TimelinePage {timeline} {title}>
    {#snippet header()}
        <p class="tag-header" aria-hidden="true">{title}</p>
    {/snippet}
</TimelinePage>

<style>
@layer components {
    .tag-header {
        display: flex;
        align-items: center;
        min-height: var(--size-target);
        margin: 0 0 var(--space-2);
        padding-inline: var(--post-inset);
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
        overflow-wrap: anywhere;

        /* The phone's top bar names the tag already. */
        @media (width < 43.75em) {
            display: none;
        }
    }
}
</style>
