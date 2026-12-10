<script lang="ts">
import { fullTime, postedLabel, relativeTime } from "../../ui/status/time.ts";

type Props = {
    /** When it happened, as an ISO time. */
    at: string;
    /** What the age is measured against. */
    now: Date;
    /** Makes the time a link to the post it is the time of. */
    href?: string;
};

let { at, now, href }: Props = $props();
</script>

<span class="notification-time">
    <span aria-hidden="true">·</span>
    {#if href === undefined}
        <time datetime={at} title={fullTime(at)}>{relativeTime(at, now)}</time>
    {:else}
        <a class="notification-time__link" {href} aria-label={postedLabel(at, now)}>
            <time datetime={at} title={fullTime(at)}>{relativeTime(at, now)}</time>
        </a>
    {/if}
</span>

<style>
@layer components {
    .notification-time {
        flex: none;
        color: var(--muted);
        font-size: var(--text-meta);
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
