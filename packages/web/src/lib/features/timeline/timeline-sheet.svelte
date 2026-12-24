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

<svelte:head>
    <title>{title} - Verso</title>
</svelte:head>

<Sheet class="timeline-page" {title} hideTitle flush>
    {@render header()}
    {@render children()}
</Sheet>

<style>
@layer components {
    /* The header is in the top bar, whose line divides it from the posts when no welcome is between. */
    @media (width < 43.75em) {
        :global(.timeline-page) {
            --sheet-top: 0;
        }

        :global(.timeline-page:not(:has(.welcome)) :is(.feed-list__list > *, .skeleton-rows__row):first-child) {
            border-top-color: transparent;
        }
    }
}
</style>
