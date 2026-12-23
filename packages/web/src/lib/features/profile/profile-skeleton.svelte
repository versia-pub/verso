<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import Skeleton from "../../ui/skeleton/skeleton.svelte";
import SkeletonAvatar from "../../ui/skeleton/skeleton-avatar.svelte";
import SkeletonBar from "../../ui/skeleton/skeleton-bar.svelte";
import SkeletonPost from "../../ui/skeleton/skeleton-post.svelte";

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
    <div class="profile-skeleton__header">
        <div class="profile-skeleton__banner"></div>
        <div class="profile-skeleton__bar">
            <div class="profile-skeleton__avatar">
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
        {#each { length: 4 }, index}
            <div class="profile-skeleton__row">
                <SkeletonPost {index} />
            </div>
        {/each}
    {/if}
</Skeleton>

<style>
@layer components {
    .profile-skeleton__header {
        --avatar-ring: 4px;

        display: grid;
        gap: var(--space-3);
        /* Up through the sheet's top padding. On the banner, the shell's mask would cut it off. */
        margin-block-start: calc(var(--space-2) * -1);
    }

    .profile-skeleton__banner {
        aspect-ratio: 3 / 1;
        min-height: 6rem;
        border-start-start-radius: calc(var(--radius-lg) - 1px);
        border-start-end-radius: calc(var(--radius-lg) - 1px);
        background: var(--skeleton);
    }

    /* As tall as with the header's button, which the avatar lines up with the bottom of. */
    .profile-skeleton__bar {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        min-height: calc(var(--size-target) + var(--space-2));
        margin-block-start: calc(var(--space-3) * -1);
        padding: var(--space-2) var(--post-inset) 0;
    }

    .profile-skeleton__avatar {
        --avatar-size: 6rem;

        flex: none;
        margin-block-start: calc(-1 * (var(--avatar-size) / 2 + var(--avatar-ring) +
            var(--space-2)));
        /* The picture is on the name's edge, and the ring outside it. */
        margin-inline-start: calc(-1 * var(--avatar-ring));
        padding: var(--avatar-ring);
        border-radius: calc(var(--avatar-size) * var(--avatar-round) + var(--avatar-ring));
        background: var(--surface);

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
        block-size: var(--size-target);
        border-radius: var(--radius-md);
        background: var(--skeleton);
    }

    .profile-skeleton__identity {
        padding-inline: var(--post-inset);
    }

    .profile-skeleton__name {
        font-size: var(--text-2xl);
        line-height: var(--leading-tight);
    }

    .profile-skeleton__handle {
        margin-block-start: var(--space-1);
        font-size: var(--text-md);
    }

    .profile-skeleton__body {
        display: grid;
        gap: var(--space-4);
        margin-block: var(--space-3) var(--space-5);
        padding-inline: var(--post-inset);
        font-size: var(--text-base);
    }

    .profile-skeleton__counts {
        display: flex;
        flex-wrap: wrap;
        gap: 0 var(--space-5);
        font-size: var(--text-meta);
    }

    .profile-skeleton__count {
        padding-block: var(--space-2);
    }

    .profile-skeleton__tabs {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1);
        margin-inline-start: calc(-1 * var(--tab-pad));
    }

    .profile-skeleton__tab {
        display: flex;
        align-items: center;
        min-height: 2.75rem;
        padding-inline: var(--tab-pad);
    }

    .profile-skeleton__row {
        border-top: 1px solid var(--skeleton-divider, var(--border));
    }

    @media (width < 43.75em) {
        .profile-skeleton__avatar {
            --avatar-size: 5rem;
        }

        .profile-skeleton__banner {
            border-radius: 0;
        }

        .profile-skeleton__body {
            margin-block-end: var(--space-2);
        }
    }
}
</style>
