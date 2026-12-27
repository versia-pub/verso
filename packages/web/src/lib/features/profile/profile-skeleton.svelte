<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import Skeleton from "../../ui/skeleton/skeleton.svelte";
import SkeletonAvatar from "../../ui/skeleton/skeleton-avatar.svelte";
import SkeletonBar from "../../ui/skeleton/skeleton-bar.svelte";
import SkeletonPost from "../../ui/skeleton/skeleton-post.svelte";
import "./profile-top.css";

type Props = {
    /** Whether post rows follow the header, which a follow list has none of. */
    posts: boolean;
};

let { posts }: Props = $props();

const app = useApp();
</script>

<!-- The shape of `profile-header.svelte` and of the page's body under it. -->
<!-- With no rows, the fade at the bottom would all but hide the tabs. -->
<Skeleton --skeleton-mask={posts ? undefined : "none"}>
    <div class="profile-skeleton__header profile-top">
        <div class="profile-skeleton__banner profile-top__banner"></div>
        <div class="profile-skeleton__bar profile-top__bar">
            <div class="profile-skeleton__avatar profile-top__avatar">
                <SkeletonAvatar size="var(--avatar-size)" />
            </div>
            {#if app.session.expectsSignedIn}
                <div class="profile-skeleton__button"></div>
            {/if}
        </div>
        <div class="profile-skeleton__identity">
            <div class="profile-skeleton__name">
                <SkeletonBar width="11rem" />
            </div>
            <div class="profile-skeleton__handle">
                <SkeletonBar width="13rem" />
            </div>
        </div>
    </div>
    <div class="profile-skeleton__body">
        <div>
            <SkeletonBar width="90%" />
            <SkeletonBar width="55%" />
        </div>
        <div class="profile-skeleton__counts">
            {#each ["3.5rem", "5rem", "5rem", "9.5rem"] as width, i (i)}
                <div class="profile-skeleton__count">
                    <SkeletonBar {width} />
                </div>
            {/each}
        </div>
        <div class="profile-skeleton__tabs">
            {#each ["2.5rem", "7rem", "3rem"] as width (width)}
                <div class="profile-skeleton__tab">
                    <SkeletonBar {width} />
                </div>
            {/each}
        </div>
    </div>
    {#if posts}
        <div class="rows">
            {#each { length: 4 }, index}
                <SkeletonPost {index} />
            {/each}
        </div>
    {/if}
</Skeleton>

<style>
@layer components {
    .profile-skeleton__header {
        /* Up through the sheet's top padding. On the banner, the shell's mask would cut it off. */
        margin-block-start: calc(var(--space-2) * -1);
    }

    .profile-skeleton__banner {
        background: var(--skeleton);
    }

    /* As tall as with the header's button, which the avatar lines up with the bottom of. */
    .profile-skeleton__bar {
        min-height: calc(var(--size-control) + var(--space-2));
    }

    .profile-skeleton__avatar {
        /* Inline, as the header's avatar is, so its line takes the same room below it. */
        & > :global(.skeleton-avatar) {
            display: inline-block;
        }

        /* The skeleton keeps its own colours there, so the ring names the system's. */
        @media (forced-colors: active) {
            background: Canvas;
        }
    }

    .profile-skeleton__button {
        inline-size: 7rem;
        block-size: var(--size-control);
        border-radius: var(--radius-md);
        background: var(--skeleton);
    }

    .profile-skeleton__identity {
        padding-inline: var(--post-inset);
    }

    .profile-skeleton__handle {
        margin-block-start: var(--space-1);
    }

    .profile-skeleton__body {
        display: grid;
        gap: var(--space-4);
        margin-block-start: var(--space-3);
        padding-inline: var(--post-inset);
    }

    .profile-skeleton__counts {
        display: flex;
        flex-wrap: wrap;
        gap: 0 var(--space-5);
    }

    .profile-skeleton__count {
        padding-block: var(--space-2);
    }

    .profile-skeleton__tabs {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1);
        margin-block-end: calc(-1 * var(--line));
        margin-inline: calc(-1 * var(--post-inset));
        padding-inline: calc(var(--post-inset) - var(--tab-pad));
        border-block: var(--line) solid var(--row-divider, var(--border));
    }

    .profile-skeleton__tab {
        display: flex;
        align-items: center;
        min-height: var(--size-touch);
        padding-inline: var(--tab-pad);
    }
}
</style>
