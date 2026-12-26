<script lang="ts">
import type { Tag } from "../../api/mod.ts";
import { tagHref } from "./query.ts";
import { usesText, weekOf } from "./tag-week.ts";

type Props = {
    tag: Tag;
    /** The uses a full-height bar stands for. */
    peak: number;
};

let { tag, peak }: Props = $props();
</script>

<div class="tag-row">
    <div class="tag-row__text">
        <a class="tag-row__name cover-link" href={tagHref(tag.name)}>
            <bdi>#{tag.name}</bdi>
        </a>
        <span class="tag-row__uses">{usesText(tag)}</span>
    </div>
    <span class="tag-row__week" aria-hidden="true">
        {#each weekOf(tag) as uses, day (day)}
            <span
                class="tag-row__day"
                style:block-size={uses === 0 ? "2px" : `max(3px, ${uses / peak * 100}%)`}
            ></span>
        {/each}
    </span>
</div>

<style>
@layer components {
    /* The name's link covers the row. */
    .tag-row {
        position: relative;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2) var(--post-gap);
        padding: var(--row-pad) var(--post-inset);
        transition: background-color var(--duration-fast) var(--ease-out);

        @media (hover: hover) {
            &:hover {
                background: var(--hover);
            }
        }

        &:active {
            background: var(--press);
        }
    }

    .tag-row__text {
        display: grid;
        /* The bars wrap below once the text has less room than this. */
        flex: 1 1 8rem;
        min-width: 0;
    }

    .tag-row__name {
        color: var(--text);
        font-family: var(--font-display);
        font-size: var(--text-md);
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    .tag-row__uses {
        color: var(--muted);
        font-size: var(--text-sm);
        font-variant-numeric: tabular-nums;
    }

    .tag-row__week {
        --tag-row-bar: var(--space-2);
        --tag-row-week-height: 36px;

        display: flex;
        flex: none;
        align-items: flex-end;
        gap: var(--space-1);
        block-size: var(--tag-row-week-height);
        margin-inline-start: auto;
    }

    .tag-row__day {
        inline-size: var(--tag-row-bar);
        border-start-start-radius: 2px;
        border-start-end-radius: 2px;
        background: var(--muted);

        @media (forced-colors: active) {
            background: CanvasText;
        }
    }
}
</style>
