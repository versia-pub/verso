<div class="skeleton-actions">
    {#each { length: 5 }, i}
        <div class="skeleton-actions__action" class:skeleton-actions__action--end={i === 3}></div>
    {/each}
</div>

<style>
@layer components {
    /* Spaced like the real actions, which close up in a narrow row. */
    .skeleton-actions {
        container-type: inline-size;
        display: flex;
        align-items: center;
        block-size: var(--size-action);

        @media (pointer: coarse) {
            margin-block-start: var(--status-actions-room, var(--space-0));
        }
    }

    .skeleton-actions__action {
        inline-size: var(--size-icon);
        block-size: var(--size-icon);
        border-radius: 50%;
        background: var(--skeleton);

        &:not(:last-child) {
            margin-inline-end: var(--space-4);

            @container (width < 18.5rem) {
                margin-inline-end: var(--space-2);
            }
        }

        &.skeleton-actions__action--end {
            margin-inline-start: auto;
        }
    }
}
</style>
