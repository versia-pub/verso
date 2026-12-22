<script lang="ts">
type Props = {
    /** A CSS length; a post's avatar by default. */
    size?: string;
};

let { size = "var(--post-avatar)" }: Props = $props();
</script>

<div class="skeleton-avatar" style:inline-size={size} style:block-size={size}></div>

<style>
@layer components {
    .skeleton-avatar {
        flex: none;
        border-radius: var(--radius-md);
        background: var(--skeleton);
    }
}
</style>
