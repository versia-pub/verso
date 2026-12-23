<script lang="ts">
import { clock } from "../clock.svelte.ts";
import { fullTime, relativeTime } from "./time.ts";

type Props = {
    /** The time, as an ISO time. */
    at: string;
};

let { at }: Props = $props();
</script>

<time class="relative-time" datetime={at} title={fullTime(at)}>{relativeTime(at, clock.now)}</time>

<style>
@layer components {
    .relative-time {
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 500;
        white-space: nowrap;
    }
}
</style>
