<div class="skeleton-actions">
    {#each { length: 4 }, i}
        <div class="skeleton-actions__action" class:skeleton-actions__action--end={i === 3}></div>
    {/each}
</div>

<style>
@layer components {
    /* The columns of the real actions without counts. */
    .skeleton-actions {
        display: grid;
        grid-template-columns: repeat(3, min(4.25rem, (100% - 20px) / 3)) 1fr;
        align-items: center;
        block-size: var(--size-action);
    }

    .skeleton-actions__action {
        inline-size: 20px;
        block-size: 20px;
        border-radius: 50%;
        background: var(--skeleton);

        &.skeleton-actions__action--end {
            justify-self: end;
        }
    }
}
</style>
