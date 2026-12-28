<script module lang="ts">
import type { Client, List } from "../../api/mod.ts";
import type { ListsState } from "../lists/lists-state.svelte.ts";
import { ListMembership } from "../profile/list-membership.svelte.ts";

/** The viewer's lists and which of them hold the account `accountId`, not loaded yet. */
export const listsOf = (client: Client, lists: ListsState, accountId: string): ListMembership =>
    new ListMembership(
        {
            accountLists: (id) => client.accounts.lists(id),
            add: (listId, id) => client.lists.addAccounts(listId, [id]),
            remove: (listId, id) => client.lists.removeAccounts(listId, [id]),
        },
        lists,
        accountId,
    );
</script>

<script lang="ts">
import { tick } from "svelte";
import { listTitleLimit } from "../../api/mod.ts";
import { announce } from "../../ui/announce.svelte.ts";
import { actOnce } from "../../ui/act-once.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import Checkbox from "../../ui/checkbox.svelte";
import LoadState from "../../ui/load-state.svelte";
import MenuPanel from "../../ui/menu/menu-panel.svelte";
import ScrollFade from "../../ui/scroll-fade.svelte";
import { notMade } from "../lists/not-made.ts";
import { listTask } from "../profile/profile-menu.ts";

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

/** Puts the account in `list` or takes it out, and calls `done` once the server has. */
const toggle = (list: List, done?: () => void, held = membership, who = handle): void => {
    // `held` and `who` are read now, as a Retry can come once the panel has gone. It sets what was
    // wanted, so it does nothing if the list already is that way.
    const wanted = !held.has(list.id);
    const set = async (): Promise<void> => {
        if (held.has(list.id) !== wanted) await held.toggle(list.id);
        done?.();
    };
    const what = listTask(wanted, who, list.title);

    void app.toasts.act(set, { what, id: `${held.accountId}:${list.id}` });
};

let title = $state("");
let sending = $state(false);
let body = $state<HTMLElement>();
let field = $state<HTMLInputElement>();

const create = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    // A press on Create would otherwise leave the focus on it.
    field?.focus();

    const sent = title;
    const { lists } = app;
    if (lists === undefined || sent.trim() === "" || sending) return;

    // Read now, as a Retry can come once the panel has gone.
    const held = membership;
    const who = handle;

    const make = async (): Promise<void> => {
        sending = true;
        let made: List;
        try {
            made = await lists.create({ title: sent.trim() });
        } catch (thrown) {
            const refusal = notMade(thrown);
            if (refusal === undefined) throw thrown;
            app.toasts.show(refusal, "error");

            return;
        } finally {
            sending = false;
        }

        if (title === sent) title = "";
        toggle(made, () => announce(`Added ${who} to ${made.title}`), held, who);

        await tick();
        // The new list is last, and its row may push the field out of a short sheet.
        body?.querySelector(".lists-panel__lists > :last-child")?.scrollIntoView({
            block: "nearest",
        });
        field?.scrollIntoView({ block: "nearest" });
    };

    await actOnce(app.toasts, make, { what: "make the list", id: sent });
};
</script>

<MenuPanel title="Lists" {opener}>
    <!-- Not a grid item of the panel, so the empty region adds no gap. -->
    <div class="lists-panel__content">
        <LoadState
            task={membership.task}
            loading="Loading lists…"
            failed="Couldn't load your lists."
            line
            next={() => body?.querySelector<HTMLElement>("input[type=checkbox]") ?? body}
            data-keep-open
        />
        {#if membership.task.status === "ready" || membership.lists.length > 0}
            <div
                bind:this={body}
                class={[
                    "lists-panel__body",
                    membership.task.status === "failed" && "lists-panel__body--below",
                ]}
            >
                {#if membership.lists.length === 0}
                    <p class="lists-panel__text">You have no lists yet.</p>
                {:else}
                    <ScrollFade class="lists-panel__lists">
                        {#each membership.lists as list (list.id)}
                            <Checkbox
                                checked={membership.has(list.id)}
                                onChange={() => toggle(list)}
                                onclick={(event) => {
                                    // A change on its way would leave the box out of step with the lists.
                                    if (membership.pending(list.id)) event.preventDefault();
                                }}
                            >
                                <bdi class="lists-panel__list-title">{list.title}</bdi>
                            </Checkbox>
                        {/each}
                    </ScrollFade>
                {/if}
                <form class="lists-panel__new" data-keep-open onsubmit={create}>
                    <input
                        bind:this={field}
                        bind:value={title}
                        class="input"
                        aria-label="New list"
                        placeholder="New list"
                        maxlength={listTitleLimit}
                        autocomplete="off"
                        dir="auto"
                    >
                    <Button
                        type="submit"
                        variant="strong"
                        aria-disabled={title.trim() === "" || sending}
                    >Create</Button>
                </form>
            </div>
        {/if}
    </div>
    {#snippet actions()}
        <Button variant="ghost" data-keep-open onclick={onback}>Back</Button>
    {/snippet}
</MenuPanel>

<style>
@layer components {
    /* The panel has the side padding. */
    .lists-panel__content {
        --post-inset: 0;
    }

    .lists-panel__text {
        margin: 0;
        color: var(--muted);
    }

    .lists-panel__body {
        display: grid;
        gap: var(--space-2);
    }

    .lists-panel__body--below {
        padding-block-start: var(--space-2);
        border-block-start: var(--line) solid var(--border);
    }

    :global(.lists-panel__lists) {
        /* Room for the boxes' focus rings, which the scrolling clips. */
        margin-inline: calc(-1 * var(--space-2));
        padding-inline: var(--space-2);
        max-block-size: 16rem;
    }

    .lists-panel__new {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: var(--space-2);

        /* Large text moves Create below the field. */
        & input {
            flex: 1 1 7rem;
            min-inline-size: 0;
        }

        & :global(.button) {
            min-height: var(--size-field);
        }
    }

    .lists-panel__list-title {
        overflow-wrap: anywhere;
    }
}
</style>
