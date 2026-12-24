<script lang="ts">
import type { Visibility } from "../../api/mod.ts";
import { clock } from "../../ui/clock.svelte.ts";
import RelativeTime from "../../ui/status/relative-time.svelte";
import { postedLabel } from "../../ui/status/time.ts";
import VisibilityMarker from "../../ui/status/visibility-marker.svelte";

type Props = {
    /** When it happened, as an ISO time. */
    at: string;
    /** Makes the time a link to the post it is the time of. */
    href?: string;
    /** Who can see that post, shown before the time unless it is public. */
    visibility?: Visibility;
};

let { at, href, visibility }: Props = $props();
</script>

<span class="notification-time">
    <span aria-hidden="true">·</span>
    {#if visibility !== undefined}
        <VisibilityMarker {visibility} />
    {/if}
    {#if href === undefined}
        <RelativeTime {at} />
    {:else}
        <a class="notification-time__link" {href} aria-label={postedLabel(at, clock.now)}>
            <RelativeTime {at} />
        </a>
    {/if}
</span>

<style>
@layer components {
    .notification-time {
        flex: none;
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 500;
        white-space: nowrap;
    }

    /* A 44px target around the short time, which takes no room. */
    .notification-time__link {
        position: relative;
        color: inherit;
        font-weight: inherit;
        text-decoration: none;

        &::after {
            content: "";
            position: absolute;
            inset: calc((100% - var(--size-target)) / 2);
        }

        &:hover {
            text-decoration: underline;
        }

        /* No offset, or the ring covers the "·" before it. */
        &:focus-visible {
            text-decoration: underline;
            outline-offset: 0;
        }
    }
}
</style>
