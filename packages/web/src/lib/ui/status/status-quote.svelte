<script lang="ts">
import type { Status } from "../../api/mod.ts";
import { nameOf } from "./name.ts";
import { postPath } from "./post-path.ts";
import RelativeTime from "./relative-time.svelte";
import StatusCompact from "./status-compact.svelte";

type Props = {
    /** The status that is quoted. */
    status: Status;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
};

let { status, domain }: Props = $props();

const name = $derived(nameOf(status.account));
</script>

<div class="status-quote">
    <StatusCompact {status} {domain} lines={6}>
        {#snippet time()}
            <a class="status-quote__link" href={postPath(status)}>
                <span class="visually-hidden">Quoted post by {name}, </span>
                <RelativeTime at={status.created_at} />
            </a>
        {/snippet}
    </StatusCompact>
</div>

<style>
@layer components {
    .status-quote {
        container-type: inline-size;
        position: relative;
        min-width: 0;
        padding: var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        color: var(--text);
        font-weight: 400;
        transition: background-color var(--duration-fast) var(--ease-out);
    }

    /* In browsers that give a container layout containment, it would trap the link's cover. */
    .status-quote > :global(.status-compact) {
        container-type: normal;
    }

    @media (hover: hover) {
        .status-quote:hover {
            background: var(--hover);
        }
    }

    /* A link in the text is its own target, so it doesn't press the card. */
    .status-quote:active:not(:has(a:not(.status-quote__link):active)) {
        background: var(--press);
    }

    /* The link covers the whole card; links in the text stay above it. */
    .status-quote__link {
        text-decoration: none;

        &::after {
            content: "";
            position: absolute;
            inset: 0;
            border-radius: var(--radius-md);
        }

        &:focus-visible {
            outline: none;
        }

        &:focus-visible::after {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: 2px;
        }
    }
}
</style>
