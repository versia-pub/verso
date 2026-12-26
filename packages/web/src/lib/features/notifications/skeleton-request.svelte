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
    <div class="skeleton-request__body">
        <div class="skeleton-request__who">
            <SkeletonAvatar />
            <div class="skeleton-request__text">
                <div class="skeleton-request__name">
                    <SkeletonBar width={shape.name} />
                </div>
                <div class="skeleton-request__handle">
                    <SkeletonBar width={shape.handle} />
                </div>
            </div>
        </div>
        <div class="skeleton-request__actions">
            <div class="skeleton-request__button skeleton-request__button--filled"></div>
            <div class="skeleton-request__button">
                <SkeletonBar width="3.25rem" />
            </div>
        </div>
    </div>
</div>

<style>
@layer components {
    /* Laid out like a compact follow request, so the rows are as tall. */
    .skeleton-request {
        container-type: inline-size;
        padding: var(--row-pad) var(--post-inset);
    }

    .skeleton-request__body {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-1);

        @container (inline-size >= 30rem) {
            display: flex;
            align-items: center;
            gap: var(--space-3);
        }
    }

    .skeleton-request__who {
        display: flex;
        flex: 1;
        gap: var(--post-gap);
        min-width: 0;
    }

    .skeleton-request__text {
        flex: 1;
        min-width: 0;
    }

    .skeleton-request__handle {
        font-size: var(--text-sm);
    }

    .skeleton-request__actions {
        display: flex;
        flex: none;
        gap: var(--space-3);
        margin-block-start: var(--space-2);
        margin-inline-start: calc(var(--post-avatar) + var(--post-gap));

        @container (inline-size >= 30rem) {
            margin-block-start: 0;
            margin-inline-start: 0;
        }
    }

    .skeleton-request__button {
        display: grid;
        place-items: center;
        inline-size: 5.5rem;
        block-size: var(--size-target);
        border-radius: var(--radius-md);

        &.skeleton-request__button--filled {
            background: var(--skeleton);
        }
    }
}
</style>
