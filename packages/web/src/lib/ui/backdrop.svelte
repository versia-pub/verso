<script lang="ts">
type Props = {
    /** The image, which covers the window behind the page. */
    src: string;
};

let { src }: Props = $props();

let loaded = $state(false);

// Takes the loaded class off, so the opacity transition fades it out, and keeps the image until
// that ends. Reduced motion has no transition, so the duration is 0 and it goes at once.
const leave = (image: HTMLElement) => {
    image.classList.remove("page-backdrop--loaded");

    return { duration: parseFloat(getComputedStyle(image).transitionDuration) * 1000 };
};
</script>

<img class="page-backdrop" class:page-backdrop--loaded={loaded} {src} alt="" aria-hidden="true"
    loading="lazy" onload={() => (loaded = true)} out:leave />

<style>
@layer components {
    /* Behind the app shell and above the page's background, which the canvas takes from the body.
       It shows once it has loaded, so no half of it is painted. */
    .page-backdrop {
        position: fixed;
        inset: 0;
        z-index: -1;
        width: 100%;
        height: 100%;
        object-fit: cover;
        opacity: 0;
        transition: opacity var(--duration-base) var(--ease-out);

        &.page-backdrop--loaded {
            opacity: 1;
        }
    }

    @media (width < 43.75em) {
        .page-backdrop {
            display: none;
        }
    }
}
</style>
