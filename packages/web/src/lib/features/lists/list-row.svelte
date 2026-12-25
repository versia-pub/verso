<script lang="ts">
import EyeOff from "@lucide/svelte/icons/eye-off";
import type { List } from "../../api/mod.ts";
import Avatar from "../../ui/avatar.svelte";
import Chip from "../../ui/chip.svelte";
import { onceNear } from "../../ui/near-end.ts";
import Skeleton from "../../ui/skeleton/skeleton.svelte";
import SkeletonAvatar from "../../ui/skeleton/skeleton-avatar.svelte";
import SkeletonBar from "../../ui/skeleton/skeleton-bar.svelte";
import { plainNameOf } from "../../ui/status/name.ts";
import type { ListMembers } from "./list-members.svelte.ts";
import MemberNames from "./member-names.svelte";
import { listHref } from "./names.ts";

type Props = {
    /** The row's list. A placeholder of a whole row shows without one. */
    list?: List;
    members?: ListMembers;
    /** Called once, when the row first comes near the screen. */
    onnear?: () => void;
};

let { list, members, onnear }: Props = $props();

const accounts = $derived(members?.accounts);
const failed = $derived(accounts === undefined && members?.task.status === "failed");
</script>

{#snippet placeholders()}
    <div class="list-row__names">
    <SkeletonBar width="10rem" />
</div>
    <div class="list-row__faces">
        {#each { length: 3 }}
            <SkeletonAvatar size="var(--size-avatar)" />
        {/each}
    </div>
{/snippet}

<div class="list-row" {@attach onnear && onceNear(onnear)}>
    <div class="list-row__head">
        {#if list === undefined}
            <div class="list-row__title"><SkeletonBar width="8rem" /></div>
        {:else}
            <a class="list-row__title list-row__link" href={listHref(list.id)}>
                <bdi>{list.title}</bdi>
            </a>
            {#if list.exclusive}
                <Chip size="medium">
                    <EyeOff size={16} aria-hidden="true" />
                    Hidden from Home
                </Chip>
            {/if}
        {/if}
    </div>
    {#if list === undefined}
        {@render placeholders()}
    {:else if members?.task.status === "loading" && accounts === undefined}
        <div class="list-row__loading">
            <Skeleton>{@render placeholders()}</Skeleton>
        </div>
    {:else if accounts === undefined && !failed}
        <!-- Not asked for yet. A skeleton left mounted far off screen never ends the app's run. -->
        <div class="list-row__waiting">{@render placeholders()}</div>
    {:else}
        <p class="list-row__names">
            {#if accounts === undefined}
                Couldn't load members
            {:else}
                <MemberNames {accounts} more={members?.more ?? false} />
            {/if}
        </p>
        <div class="list-row__faces" aria-hidden="true">
            {#each accounts ?? [] as account (account.id)}
                <Avatar name={plainNameOf(account)} src={account.avatar} />
            {/each}
        </div>
    {/if}
</div>

<style>
@layer components {
    /* The title's link covers the row, so the names and faces open the list too. */
    .list-row {
        --size-avatar: 56px;

        position: relative;
        padding: var(--row-pad) var(--post-inset);
        transition: background-color var(--duration-fast) var(--ease-out);

        @media (hover: hover) {
            &:hover {
                background: var(--hover);
            }
        }

        &:active {
            background: var(--press);
        }
    }

    .list-row__head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-1) var(--space-3);
        font-weight: 600;
    }

    /* Takes the line's spare room, so what follows is at its end or else on its own line. */
    .list-row__title {
        flex: 1 0 auto;
        max-width: 100%;
        color: var(--text);
        font-family: var(--font-display);
        font-size: var(--text-lg);
        overflow-wrap: anywhere;
    }

    .list-row__link {
        text-decoration: none;

        &::after {
            position: absolute;
            inset: 0;
            content: "";
        }

        &:focus-visible {
            outline: none;
        }

        &:focus-visible::after {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: calc(-1 * var(--focus-width));
        }
    }

    .list-row__names {
        margin: var(--space-1) 0 0;
        overflow: hidden;
        color: var(--muted);
        font-size: var(--text-sm);
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .list-row__loading {
        --skeleton-mask: none;
    }

    .list-row__waiting {
        visibility: hidden;
    }

    /* One line of whole pictures: those that don't fit wrap out of sight. */
    .list-row__faces {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
        height: var(--size-avatar);
        margin-block-start: var(--space-2);
        overflow: hidden;
    }
}
</style>
