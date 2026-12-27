<script lang="ts">
import Pencil from "@lucide/svelte/icons/pencil";
import AvatarStack from "../../ui/avatar-stack.svelte";
import Button from "../../ui/button.svelte";
import Skeleton from "../../ui/skeleton/skeleton.svelte";
import SkeletonAvatar from "../../ui/skeleton/skeleton-avatar.svelte";
import SkeletonBar from "../../ui/skeleton/skeleton-bar.svelte";
import { plainNameOf } from "../../ui/status/name.ts";
import type { ListMembers } from "./list-members.svelte.ts";
import MemberNames from "./member-names.svelte";

type Props = {
    /** The list's members. A placeholder shows without them, and until they load. */
    members?: ListMembers;
    /** Opens the list's settings. There is no button without it. */
    onedit?: () => void;
};

let { members, onedit }: Props = $props();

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
        <p class="members-line__names truncate">
            <MemberNames {accounts} more={members?.more ?? false} />
        </p>
    {:else if members?.task.status === "failed"}
        <p class="members-line__names truncate">Couldn't load members</p>
    {:else}
        <Skeleton>
            <div class="members-line__placeholder">
                <SkeletonAvatar size="{FACE}px" />
                <SkeletonBar width="9rem" />
            </div>
        </Skeleton>
    {/if}
    {#if onedit !== undefined}
        <Button variant="ghost" size="small" class="members-line__edit" onclick={onedit}>
            <Pencil size={16} aria-hidden="true" />
            Edit list
        </Button>
    {/if}
</div>

<style>
@layer components {
    .members-line {
        --skeleton-mask: none;
        --stack-border: var(--line-strong);

        display: flex;
        flex-wrap: wrap;
        align-items: center;
        align-content: center;
        gap: var(--space-2);
        min-height: var(--size-touch);
        /* The first post's own line lies on this one. */
        margin-block-end: calc(-1 * var(--line));
        padding: var(--space-1) var(--post-inset);
        border-bottom: var(--line) solid var(--border);
        color: var(--muted);

        /* Up to the title, over the space under the timeline's line. */
        @media (width >= 43.75em) {
            margin-block-start: calc(-1 * var(--space-2));

            /* With a finger the button is pressed over more, up to the title's own buttons. */
            @media (pointer: coarse) {
                margin-block-start: calc(-1 * var(--space-1));
            }
        }
    }

    /* The first picture is on the text's edge, and its ring outside it. */
    .members-line__faces {
        display: flex;
        flex: none;
        margin-inline-start: calc(-1 * var(--stack-border));
    }

    /* `MemberNames` cuts the names to fit. With less than 5rem for them, the button wraps. */
    .members-line__names {
        flex: 1 1 5rem;
        min-inline-size: 0;
        margin: 0;
    }

    .members-line :global(.skeleton) {
        flex: 1 1 5rem;
        min-inline-size: 0;
        overflow: hidden;
    }

    /* Its text ends on the inset, and the button's padding hangs outside, as the search's does. */
    .members-line :global(.button.members-line__edit) {
        flex: none;
        margin-inline-end: calc(-1 * var(--space-3));
    }

    .members-line__placeholder {
        display: flex;
        align-items: center;
        gap: var(--space-2);
    }
}
</style>
