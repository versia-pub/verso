<script lang="ts">
import type { PreviewCard } from "../../api/mod.ts";

type Props = {
    card: PreviewCard;
};

let { card }: Props = $props();

const domain = $derived(URL.canParse(card.url) ? new URL(card.url).hostname : card.url);
</script>

<a class="status-card" href={card.url} target="_blank" rel="noopener noreferrer">
    {#if card.image !== null}
        <img class="status-card__image" src={card.image} alt={card.image_description} loading="lazy" />
    {/if}
    <span class="status-card__text">
        <span class="status-card__domain">{domain}</span>
        <span class="status-card__title">{card.title}</span>
        {#if card.description !== ""}
            <span class="status-card__description">{card.description}</span>
        {/if}
    </span>
</a>

<style>
@layer components {
    .status-card {
        --status-card-image: var(--size-thumb);
        --edge: var(--border);

        display: flex;
        overflow: hidden;
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-md);
        color: var(--text);
        font-weight: 400;
        text-decoration: none;
        transition: background-color var(--duration-fast) var(--ease-out);
    }

    .status-card__image {
        flex: none;
        width: var(--status-card-image);
        object-fit: cover;
        border-inline-end: var(--line) solid var(--border);
    }

    .status-card__text {
        display: grid;
        gap: var(--space-0);
        min-width: 0;
        padding: var(--space-3);
        overflow-wrap: anywhere;
    }

    .status-card__domain {
        color: var(--muted);
        font-size: var(--text-sm);
    }

    .status-card__title {
        font-weight: 600;
    }

    .status-card__description {
        display: -webkit-box;
        overflow: hidden;
        color: var(--muted);
        font-size: var(--text-sm);
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
    }

    @media (hover: hover) {
        .status-card:hover {
            background: var(--hover);
        }
    }

    .status-card:active {
        background: var(--press);
    }
}
</style>
