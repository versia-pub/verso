<script lang="ts">
import X from "@lucide/svelte/icons/x";
import type { HTMLAttributes } from "svelte/elements";
import type { Instance } from "../../api/mod.ts";
import BrandMark from "../brand-mark.svelte";
import Button from "../button.svelte";
import { closeOnLeave, closeOnPick } from "../popover-close.ts";
import ScrollFade from "../scroll-fade.svelte";
import ServerDetails from "./server-details.svelte";

type Props = HTMLAttributes<HTMLDivElement> & {
    /** The `popovertarget` of the button that opens it. */
    id: string;
    /** The `anchor-name` of that button, which it lies over. */
    anchor: string;
    instance: Instance;
    /** The URL of the server's picture, if it has one. */
    picture: string | undefined;
};

let { id, anchor, instance, picture, class: className, ...rest }: Props = $props();
</script>

<!-- `closeOnPick` closes it, and `autofocus` takes the focus when it opens. -->
{#snippet close()}
    <Button variant="icon-soft" class="server-about__close" aria-label="Close" autofocus>
    <X size={20} aria-hidden="true" />
</Button>
{/snippet}

<!-- It covers the links that Tab goes to next, so leaving it closes it. -->
<div
    {...rest}
    {id}
    class={["popover-surface server-about", className]}
    style:position-anchor={anchor}
    popover="auto"
    role="dialog"
    aria-labelledby="{id}-name"
    {@attach closeOnPick}
    {@attach closeOnLeave(() => true)}
>
    {#if picture !== undefined}
        <div class="server-about__cover">
            <img src={picture} alt="" />
            {@render close()}
        </div>
    {/if}
    <div class="server-about__head">
        <BrandMark {instance} />
        <div class="server-about__names">
            <h2 class="title" id="{id}-name">{instance.title}</h2>
            {#if instance.domain !== instance.title}
                <p class="server-about__domain">{instance.domain}</p>
            {/if}
        </div>
        {#if picture === undefined}
            {@render close()}
        {/if}
    </div>
    <ScrollFade class="server-about__body" tabindex={0} role="region" aria-label="About this server">
        <ServerDetails {instance} />
    </ScrollFade>
</div>

<style>
@layer components {
    .server-about {
        --server-about-width: 19rem;

        top: anchor(top);
        inset-inline-start: anchor(start);
        flex-direction: column;
        width: max(anchor-size(width), var(--server-about-width));
        max-width: calc(100vw - 2 * var(--space-5));
        /* Down to the bottom of the left column, which sets the height. */
        max-height: calc(var(--side-nav-height) - 2 * var(--space-3));
        padding: 0;
        overflow: hidden;
        border-radius: var(--radius-lg);
        /* The side nav around it turns these off. */
        -webkit-touch-callout: default;
        user-select: text;

        &:popover-open {
            display: flex;
        }
    }

    .server-about__cover {
        position: relative;
        flex: none;
        height: calc(var(--size-avatar-lg) + var(--space-5));

        & img {
            display: block;
            width: 100%;
            height: 100%;
            object-fit: cover;
        }
    }

    .server-about__cover :global(.server-about__close) {
        position: absolute;
        inset-block-start: var(--space-2);
        inset-inline-end: var(--space-2);
    }

    .server-about__head {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-4);
    }

    .server-about__names {
        flex: 1;
        min-width: 0;
        overflow-wrap: anywhere;
    }

    .server-about__domain {
        margin: 0;
        color: var(--muted);
    }

    .server-about :global(.server-about__body) {
        min-height: 0;
        padding: 0 var(--space-4) var(--space-4);

        /* Inside, as the panel would clip it, and without the fade, which would cover its end. */
        &:focus-visible {
            mask-image: none;
            outline-offset: calc(-1 * var(--focus-width));
        }
    }

    /* In a short window the picture and name could fill the panel, so all of it scrolls. */
    @media (height < 40rem) {
        .server-about {
            overflow-y: auto;
        }

        .server-about :global(.server-about__body) {
            flex: none;
            overflow: visible;
        }
    }

    @supports not (anchor-name: --x) {
        .server-about {
            top: calc(var(--space-5) + var(--space-3));
            inset-inline-start: max(
                var(--space-5),
                env(safe-area-inset-left),
                env(safe-area-inset-right)
            );
            width: var(--server-about-width);
        }
    }
}
</style>
