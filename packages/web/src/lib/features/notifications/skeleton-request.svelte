<script lang="ts">
import SkeletonAvatar from "../../ui/skeleton/skeleton-avatar.svelte";
import SkeletonBar from "../../ui/skeleton/skeleton-bar.svelte";

type Props = {
    /** Which row it is, which picks its shape. */
    index: number;
};

let { index }: Props = $props();

const SHAPES = [
    { name: "9rem", handle: "7rem" },
    { name: "7rem", handle: "9rem" },
    { name: "11rem", handle: "6rem" },
];

const shape = $derived(SHAPES[index % SHAPES.length]);
</script>

<div class="skeleton-request">
    <div class="skeleton-request__row">
        <SkeletonAvatar />
        <div class="skeleton-request__main">
            <div class="skeleton-request__name">
                <SkeletonBar width={shape.name} />
            </div>
            <div class="skeleton-request__handle">
                <SkeletonBar width={shape.handle} />
            </div>
            <div class="skeleton-request__actions">
                <div class="skeleton-request__button skeleton-request__button--filled"></div>
                <div class="skeleton-request__button">
                    <SkeletonBar width="3.25rem" />
                </div>
            </div>
        </div>
    </div>
</div>

<style>
@layer components {
    /* Laid out like `request-row.svelte`, so the rows are as tall. */
    .skeleton-request {
        container-type: inline-size;
    }

    .skeleton-request__row {
        display: flex;
        align-items: flex-start;
        gap: var(--space-3);
        padding: var(--space-2) var(--post-inset);
    }

    .skeleton-request__main {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        min-width: 0;

        @container (inline-size >= 30rem) {
            grid-template-columns: minmax(0, 1fr) auto;
            column-gap: var(--space-3);
        }
    }

    .skeleton-request__name,
    .skeleton-request__handle {
        grid-column: 1;
    }

    .skeleton-request__actions {
        display: flex;
        gap: var(--space-2);
        margin-block-start: var(--space-2);

        @container (inline-size >= 30rem) {
            grid-column: 2;
            grid-row: 1 / span 2;
            align-self: center;
            margin-block-start: 0;
        }
    }

    .skeleton-request__button {
        display: grid;
        place-items: center;
        inline-size: 4.5rem;
        block-size: var(--size-control-sm);
        border-radius: var(--radius-md);

        &.skeleton-request__button--filled {
            background: var(--skeleton);
        }
    }
}
</style>
