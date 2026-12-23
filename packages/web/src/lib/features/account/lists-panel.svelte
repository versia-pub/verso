<script module lang="ts">
import type { Client, List } from "../../api/mod.ts";
import { ListMembership } from "../profile/list-membership.svelte.ts";

/** The viewer's lists and which of them hold the account `accountId`, not loaded yet. */
export const listsOf = (client: Client, accountId: string): ListMembership =>
    new ListMembership({
        lists: () => client.lists.list(),
        accountLists: (id) => client.accounts.lists(id),
        add: (listId, id) => client.lists.addAccounts(listId, [id]),
        remove: (listId, id) => client.lists.removeAccounts(listId, [id]),
    }, accountId);
</script>

<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import Checkbox from "../../ui/checkbox.svelte";
import LoadState from "../../ui/load-state.svelte";
import MenuPanel from "../../ui/menu/menu-panel.svelte";
import { listError } from "../profile/profile-menu.ts";

type Props = {
    /** From `listsOf`, and loading or loaded. */
    membership: ListMembership;
    /** Like `@bob`. */
    handle: string;
    /** The "Add to list…" item. */
    opener: () => HTMLElement | undefined;
    onback: () => void;
};

let { membership, handle, opener, onback }: Props = $props();

const app = useApp();

const toggle = (list: List): void => {
    const error = listError(!membership.has(list.id), handle, list.title);
    void app.toasts.act(membership.toggle(list.id), error);
};
</script>

<MenuPanel title="Lists" {opener}>
    <!-- Not a grid item of the panel, so the empty region adds no gap. -->
    <div>
        <LoadState
            task={membership.task}
            loading="Loading lists…"
            failed="Couldn't load your lists."
            data-keep-open
        />
        {#if membership.task.status === "ready" || membership.lists.length > 0}
            <div class="lists-panel__body">
                {#if membership.lists.length === 0}
                    <p class="lists-panel__text">You have no lists yet.</p>
                    <a href="/lists">Make one on the Lists page</a>
                {:else}
                    <div class="lists-panel__lists">
                        {#each membership.lists as list (list.id)}
                            <Checkbox
                                checked={membership.has(list.id)}
                                onChange={() => toggle(list)}
                                onclick={(event) => {
                                    // A change on its way would leave the box out of step with the lists.
                                    if (membership.pending(list.id)) event.preventDefault();
                                }}
                            >
                                <span class="lists-panel__list-title">{list.title}</span>
                            </Checkbox>
                        {/each}
                    </div>
                {/if}
            </div>
        {/if}
    </div>
    {#snippet actions()}
        <Button variant="ghost" data-keep-open onclick={onback}>Back</Button>
    {/snippet}
</MenuPanel>

<style>
/* Registered so the lists' scroll fade can animate it. */
@property --lists-panel-fade {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
}

@layer components {
    .lists-panel__text {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .lists-panel__body {
        display: grid;
        gap: var(--space-2);
    }

    .lists-panel__lists {
        --lists-panel-fade-size: var(--space-6);

        max-block-size: 16rem;
        overflow: auto;
        overscroll-behavior: contain;

        /* Without overflow the timeline is inactive, so the fade stays at 0 and nothing fades. */
        @supports (animation-timeline: scroll()) {
            mask-image: linear-gradient(
                to bottom,
                #000 calc(100% - var(--lists-panel-fade)),
                transparent
            );
            animation: lists-panel-fade linear both;
            animation-timeline: scroll(self);
        }
    }

    @keyframes lists-panel-fade {
        from,
        90% {
            --lists-panel-fade: var(--lists-panel-fade-size);
        }

        to {
            --lists-panel-fade: 0px;
        }
    }

    .lists-panel__list-title {
        overflow-wrap: anywhere;
    }
}
</style>
