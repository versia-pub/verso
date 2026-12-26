<script lang="ts">
import type { Snippet } from "svelte";
import Sheet from "../../ui/sheet.svelte";

type Props = {
    /** The page's name, which is its heading for assistive technology and its tab's title. */
    title: string;
    /** The row above the statuses. */
    header: Snippet;
    children: Snippet;
};

let { title, header, children }: Props = $props();
</script>

<Sheet class="timeline-page" {title} hideTitle flush>
    {@render header()}
    {@render children()}
</Sheet>

<style>
@layer components {
    :global(.timeline-page) {
        --sheet-top: 0;
    }

    @media (width >= 43.75em) {
        :global(.timeline-page:has(.welcome)) {
            --sheet-top: var(--space-2);
        }
    }

    /* The header is in the top bar, whose line divides it from the posts when no welcome is between. */
    @media (width < 43.75em) {
        :global(.timeline-page:not(:has(.welcome))) {
            --first-divider: transparent;
        }
    }
}
</style>
