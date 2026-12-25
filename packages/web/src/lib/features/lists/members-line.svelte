<script lang="ts">
import AvatarStack from "../../ui/avatar-stack.svelte";
import Skeleton from "../../ui/skeleton/skeleton.svelte";
import SkeletonAvatar from "../../ui/skeleton/skeleton-avatar.svelte";
import SkeletonBar from "../../ui/skeleton/skeleton-bar.svelte";
import { plainNameOf } from "../../ui/status/name.ts";
import type { ListMembers } from "./list-members.svelte.ts";
import MemberNames from "./member-names.svelte";

type Props = {
    /** The list's members. A placeholder shows without them, and until they load. */
    members?: ListMembers;
};

let { members }: Props = $props();

const FACE = 24;

const accounts = $derived(members?.accounts);
const faces = $derived(
    accounts?.slice(0, 3).map((account) => ({
        id: account.id,
        name: plainNameOf(account),
        avatar: account.avatar,
    })) ?? [],
);
</script>

<div class="members-line">
    {#if accounts !== undefined}
        {#if faces.length > 0}
            <span class="members-line__faces">
                <AvatarStack people={faces} size={FACE} />
            </span>
        {/if}
        <p class="members-line__names">
            <MemberNames {accounts} more={members?.more ?? false} />
        </p>
    {:else if members?.task.status === "failed"}
        <p class="members-line__names">Couldn't load members</p>
    {:else}
        <Skeleton>
            <div class="members-line__placeholder">
                <SkeletonAvatar size="{FACE}px" />
                <SkeletonBar width="9rem" />
            </div>
        </Skeleton>
    {/if}
</div>

<style>
@layer components {
    .members-line {
        --skeleton-mask: none;
        --stack-border: 2px;

        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-height: 3rem;
        /* The first post's own line lies on this one. */
        margin-block-end: -1px;
        padding-inline: var(--post-inset);
        border-bottom: 1px solid var(--border);
        color: var(--muted);
        font-size: var(--text-meta);

        /* Up to the title, over the space under the timeline's line. */
        @media (width >= 43.75em) {
            margin-block-start: calc(-1 * var(--space-2));
        }
    }

    /* The first picture is on the text's edge, and its ring outside it. */
    .members-line__faces {
        display: flex;
        flex: none;
        margin-inline-start: calc(-1 * var(--stack-border));
    }

    /* Not as wide as its names, as `MemberNames` cuts them to fit the width it is given. */
    .members-line__names {
        flex: 1;
        min-width: 0;
        margin: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .members-line__placeholder {
        display: flex;
        align-items: center;
        gap: var(--space-2);
    }
}
</style>
