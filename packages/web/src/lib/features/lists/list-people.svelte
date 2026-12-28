<!--
@component
A list's members, or the followed people a search finds, each with a button to add or remove them.
-->
<script lang="ts">
import SearchIcon from "@lucide/svelte/icons/search";
import Users from "@lucide/svelte/icons/users";
import { tick, untrack } from "svelte";
import { type Account, ApiError } from "../../api/mod.ts";
import type { LoadStatus } from "../../load/task.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import EmptyState from "../../ui/empty-state.svelte";
import ListMore from "../../ui/list-more.svelte";
import LoadState from "../../ui/load-state.svelte";
import PersonRow from "../../ui/person.svelte";
import { personOf } from "../../ui/person.ts";
import { counted } from "../../ui/status/labels.ts";
import { plainNameOf } from "../../ui/status/name.ts";
import { quoted } from "../../ui/status/plain-text.ts";
import { domainOf } from "../status/app-status.ts";
import type { ListMembers } from "./list-members.svelte.ts";
import type { PeopleSearch } from "./people-search.svelte.ts";

/** How many members show at first, and how many more each press shows. */
const PAGE = 40;

type Props = {
    members: ListMembers;
    search: PeopleSearch;
    /**
     * Called to add or remove the account `id` with `send`, which is called again on a Retry.
     * `what` says it, to follow "Couldn't".
     */
    onChange: (send: () => Promise<void>, what: string, id: string) => void;
    /** Called when the last member's row goes, to put focus somewhere. */
    onEmptied: () => void;
    /** Called when the server no longer has the list. */
    onMissing: () => void;
};

let { members, search, onChange, onEmptied, onMissing }: Props = $props();

const app = useApp();

let limit = $state(PAGE);
let label = $state<HTMLElement>();
let rows = $state<HTMLElement>();

const typed = $derived(search.text.trim() !== "");
const people = $derived.by((): readonly Account[] => {
    if (typed) return search.results ?? [];

    return members.complete ? (members.accounts ?? []).slice(0, limit) : [];
});
const more = $derived(!typed && members.complete && (members.accounts?.length ?? 0) > limit);
/** Whether the members are unknown, which also turns the buttons of results off. */
const lost = $derived(!members.complete && members.all.status === "failed");
const status = $derived.by((): LoadStatus => {
    if (lost) return "failed";
    if (typed) {
        if (search.failed) return "failed";

        return search.results === undefined ? "loading" : "ready";
    }

    return members.complete ? "ready" : "loading";
});

let answered = "";
/** The text that the results on show are for, which the next are typed over. */
const answeredText = $derived.by(() => {
    if (!search.searching) answered = search.text.trim();

    return answered;
});

$effect(() => {
    const shown = members;
    untrack(() => void shown.all.run());
});

// An answer older than one already shown is dropped, which leaves some members unknown.
$effect(() => {
    if (members.all.status === "ready" && !members.complete) {
        untrack(() => void members.all.run());
    }
});

$effect(() => {
    const { status, error } = members.all;
    if (status === "failed" && error instanceof ApiError && error.status === 404) {
        untrack(onMissing);
    }
});

// Results and members each start at their top, in the dialog's body, which holds the label.
$effect(() => {
    void typed;
    const body = label?.parentElement;
    if (body) body.scrollTop = 0;
});

const buttons = (): HTMLElement[] => [...rows?.querySelectorAll("button") ?? []];

const press = async (account: Account, index: number): Promise<void> => {
    const { id, acct } = account;
    if (!members.complete || members.pending(id)) return;

    const member = members.has(id);
    // Read now, as a Retry can come once the dialog has gone.
    const held = members;
    onChange(
        () => member ? held.remove(id) : held.add(account),
        `${member ? "remove" : "add"} @${acct}`,
        id,
    );
    if (!member || typed) return;

    // The row goes, and focus would go with it.
    await tick();
    if (people.length === 0) onEmptied();
    else buttons()[Math.min(index, people.length - 1)]?.focus();
};

const showMore = async (): Promise<void> => {
    const first = limit;
    limit += PAGE;
    await tick();
    // The last press takes its button away.
    if (!more) buttons()[first]?.focus();
};
</script>

<h3 class="visually-hidden" bind:this={label}>{typed ? "People you follow" : "Members"}</h3>

<div class="list-people__status">
    <LoadState
        {status}
        onretry={() => (lost ? void members.all.run() : search.retry())}
        loading={typed ? "Searching…" : "Loading members…"}
        failed={lost ? "Couldn't load members." : "Couldn't search."}
        line
        next={() => rows}
    >
        {#if typed && search.results !== undefined}
            <p class="visually-hidden">
                {search.results.length === 0
                ? "No one found"
                : `${counted(search.results.length, "person", "people")} found`}
            </p>
        {/if}
    </LoadState>
</div>

{#if people.length > 0}
    <ul class="list-people__rows" role="list" bind:this={rows}>
        {#each people as account, index (account.id)}
            {@const member = members.has(account.id)}
            <li class="list-people__row">
                <PersonRow who={personOf(account.id, account)} domain={domainOf(app)} />
                <Button
                    variant={member ? "soft" : "strong"}
                    size="small"
                    aria-label="{member ? 'Remove' : 'Add'} {plainNameOf(account)}"
                    aria-disabled={!members.complete}
                    onclick={() => void press(account, index)}
                >
                    {member ? "Remove" : "Add"}
                </Button>
            </li>
        {/each}
    </ul>
    {#if more}
        <ListMore label="Load more" loading={false} watch={false} onload={() => void showMore()} />
    {/if}
{:else if typed && search.results?.length === 0}
    <EmptyState
    icon={SearchIcon}
    title={`No one you follow matches ${quoted(answeredText)}`}
    hint="Only people you follow can be added."
/>
{:else if !typed && members.complete}
    <EmptyState
    icon={Users}
    title="No members yet"
/>
{/if}

<style>
@layer components {
    /* The dialog's body has the side padding. */
    .list-people__status {
        --post-inset: 0;
    }

    .list-people__status :global(.load-state__text) {
        padding-block: var(--space-3);
    }

    /* The rows have no lines of their own. */
    .list-people__status:not(:last-child):has(:global(.error-state)) {
        border-block-end: var(--line) solid var(--border);
    }

    .list-people__row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2) var(--space-3);
        padding-block: var(--space-2);
    }
}
</style>
