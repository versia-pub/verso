<script lang="ts">
type Props = {
    /** A CSS length or percentage. */
    width: string;
};

let { width }: Props = $props();
</script>

<div class="skeleton-bar" style:inline-size={width}></div>

<style>
@layer components {
    /* One line of the inherited text, so a skeleton is as tall as what it stands for. */
    .skeleton-bar {
        display: flex;
        align-items: center;
        max-inline-size: 100%;
        block-size: 1lh;

        &::before {
            content: "";
            inline-size: 100%;
            block-size: 0.7em;
            border-radius: var(--radius-pill);
            background: var(--skeleton);
        }
    }
}
</style>
