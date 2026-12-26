<script lang="ts">
import type { Status } from "../../api/mod.ts";
import { capitalised, mediaNoun } from "./labels.ts";
import { compactMedia } from "./media.ts";

type Props = {
    status: Pick<Status, "media_attachments" | "sensitive" | "spoiler_text">;
};

let { status }: Props = $props();

const media = $derived(compactMedia(status));
</script>

{#if media.kind === "thumbs"}
    <ul class="status-thumbs">
        {#each media.items as item (item.id)}
            <li class="status-thumbs__item">
                <img
                    class="status-thumbs__picture"
                    src={item.preview_url ?? undefined}
                    alt={item.description || capitalised(mediaNoun(item.type))}
                    loading="lazy"
                />
            </li>
        {/each}
    </ul>
{:else if media.kind !== "none"}
    <p class="status-thumbs__note">
        {media.kind === "hidden" ? "Sensitive media" : media.label}
    </p>
{/if}

<style>
@layer components {
    .status-thumbs {
        --status-thumbs-size: 4rem;
        display: flex;
        align-items: flex-start;
        gap: var(--space-1);
    }

    .status-thumbs__item {
        flex: 0 1 var(--status-thumbs-size);
        min-width: 0;
        aspect-ratio: 1;
    }

    .status-thumbs__picture {
        display: block;
        width: 100%;
        height: 100%;
        border-radius: var(--radius-sm);
        object-fit: cover;
        outline: var(--line) solid var(--image-outline);
        outline-offset: calc(-1 * var(--line));
    }

    .status-thumbs__note {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-sm);
    }
}
</style>
