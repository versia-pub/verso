<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import type { Instance } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import BrandMark from "../../ui/brand-mark.svelte";
import Button from "../../ui/button.svelte";
import Skeleton from "../../ui/skeleton/skeleton.svelte";
import SkeletonBar from "../../ui/skeleton/skeleton-bar.svelte";

type Props = HTMLAttributes<HTMLDivElement> & {
    /** Left out while it loads, which shows a placeholder. */
    instance: Instance | undefined;
    /** The server hides its posts from visitors, so the welcome is all the page has. */
    closed?: boolean;
};

let { instance, closed = false, class: className, ...rest }: Props = $props();

const { session } = useApp();
</script>

{#if instance === undefined}
    <Skeleton --skeleton-mask="none">
    <div class="welcome">
        <span class="welcome__mark welcome__mark-space"></span>
        <div class="welcome__title">
            <SkeletonBar width="14rem" />
        </div>
        <div class="welcome__text">
            <SkeletonBar width="75%" />
        </div>
        <span class="welcome__login welcome__login-space"></span>
    </div>
</Skeleton>
{:else}
    <div {...rest} class={["welcome", closed && "welcome--closed", className]}>
        <BrandMark class={closed ? undefined : "welcome__mark"} {instance} size="large" />
        <!-- The page's hidden heading says it too. -->
        <p class="welcome__title" aria-hidden="true">Welcome to {instance.title}</p>
        {#if !closed || instance.description}
            <p class="welcome__text">{instance.description || "Posts from people on this server."}</p>
        {/if}
        {#if closed}
            <p class="welcome__note">This server only shows posts to people who are logged in.</p>
        {/if}
        <!-- A phone's top bar has a Log in button over the posts. -->
        <Button class={closed ? "welcome__action" : "welcome__login"} onclick={() => session.login()}>
            Log in
        </Button>
    </div>
{/if}

<style>
@layer components {
    .welcome {
        display: flex;
        flex-direction: column;
        padding: var(--space-4) var(--post-inset) var(--space-5);
    }

    /* Alone in the sheet, it sits in the middle. Doubled to beat the sheet's zeroed margins. */
    .welcome--closed:last-child:last-child {
        align-items: center;
        margin-block: auto;
        padding-block: var(--space-6);
        text-align: center;

        & > p {
            text-wrap: balance;
        }
    }

    .welcome :global(.brand-mark),
    .welcome__mark-space {
        margin-block-end: var(--space-3);
    }

    .welcome__mark-space {
        width: 56px;
        height: 56px;
        border-radius: var(--radius-lg);
        background: var(--skeleton);
    }

    /* The side nav shows the mark on wider screens. */
    @media (width >= 43.75em) {
        .welcome :global(.welcome__mark) {
            display: none;
        }
    }

    .welcome__title,
    .welcome__text,
    .welcome__note {
        margin: 0;
        overflow-wrap: anywhere;
    }

    .welcome__title {
        font-family: var(--font-display);
        font-size: var(--text-2xl);
        font-weight: 700;
        line-height: var(--leading-tight);
        letter-spacing: var(--tracking-heading);
        text-wrap: balance;
    }

    .welcome__text {
        max-inline-size: 60ch;
        margin-block-start: var(--space-2);
        color: var(--muted);
        white-space: pre-line;
    }

    .welcome__note {
        margin-block-start: var(--space-3);
        color: var(--muted);
        font-size: var(--text-sm);
    }

    .welcome :global(.welcome__login),
    .welcome :global(.welcome__action) {
        margin-block-start: var(--space-4);
    }

    .welcome :global(.welcome__login) {
        align-self: flex-start;

        @media (width < 43.75em) {
            display: none;
        }
    }

    .welcome__login-space {
        width: 5rem;
        height: var(--size-target);
        border-radius: var(--radius-md);
        background: var(--skeleton);
    }
}
</style>
