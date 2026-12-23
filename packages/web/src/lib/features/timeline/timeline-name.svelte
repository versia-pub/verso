<script lang="ts">
type Props = {
    /** The timeline's name, which the page's hidden heading says too. */
    name: string;
};

let { name }: Props = $props();
</script>

<p class="timeline-name" aria-hidden="true">{name}</p>

<style>
@layer components {
    .timeline-name {
        display: flex;
        align-items: center;
        min-height: var(--size-target);
        margin: 0 0 var(--space-2);
        padding-inline: var(--post-inset);
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
        overflow-wrap: anywhere;

        /* The phone's top bar has the name. */
        @media (width < 43.75em) {
            display: none;
        }
    }
}
</style>
