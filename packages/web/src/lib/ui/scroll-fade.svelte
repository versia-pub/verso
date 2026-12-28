<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLDivElement> & {
    /** Scrolls sideways, and fades at the end of the row. */
    sideways?: boolean;
    children: Snippet;
};

let { sideways = false, children, class: className, ...rest }: Props = $props();
</script>

<!-- A box that scrolls, and fades at its end while there's more. Its user caps its size. -->
<div {...rest} class={["scroll-fade", sideways && "scroll-fade--sideways", className]}>
    {@render children()}
</div>

<style>
/* Registered so the fade can animate it. */
@property --scroll-fade {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
}

@layer components {
    .scroll-fade {
        --scroll-fade-size: var(--space-6);
        --scroll-fade-to: bottom;

        overflow: auto;
        overscroll-behavior: contain;
        /* Focus scrolls an item clear of the fade. */
        scroll-padding-block-end: var(--scroll-fade-size);

        /* Without overflow the timeline is inactive, so the fade stays at 0 and nothing fades. */
        @supports (animation-timeline: scroll()) {
            mask-image: linear-gradient(
                to var(--scroll-fade-to),
                #000 calc(100% - var(--scroll-fade)),
                transparent
            );
            animation: scroll-fade linear both;
            animation-timeline: scroll(self);
        }
    }

    .scroll-fade--sideways {
        --scroll-fade-to: right;

        scroll-padding-block-end: 0;
        scroll-padding-inline-end: var(--scroll-fade-size);
        animation-timeline: scroll(self inline);

        &:dir(rtl) {
            --scroll-fade-to: left;
        }
    }

    @keyframes scroll-fade {
        from,
        90% {
            --scroll-fade: var(--scroll-fade-size);
        }

        to {
            --scroll-fade: 0px;
        }
    }
}
</style>
