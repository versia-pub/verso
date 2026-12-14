<script lang="ts">
type Props = {
    /** The image, which covers the window behind the page. */
    src: string;
};

let { src }: Props = $props();
</script>

<img class="page-backdrop" {src} alt="" aria-hidden="true" loading="lazy" />

<style>
@layer components {
    /* Behind the app shell and above the page's background, which the canvas takes from the body. */
    .page-backdrop {
        position: fixed;
        inset: 0;
        z-index: -1;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }

    @media (width < 43.75em) {
        .page-backdrop {
            display: none;
        }
    }
}
</style>
