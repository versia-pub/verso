<script lang="ts">
import { tick } from "svelte";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import ErrorState from "../../ui/error-state.svelte";
import { keepFocus } from "../../ui/keep-focus.ts";
import PersonRow from "../../ui/person.svelte";
import { type Person, personOf } from "../../ui/person.ts";
import Spinner from "../../ui/spinner.svelte";
import FollowButton from "../profile/follow-button.svelte";
import type { FollowList } from "../profile/follow-list.svelte.ts";
import RelationshipsNotice from "../profile/relationships-notice.svelte";
import { FIRST_PEOPLE, mergePeople, peopleLeft } from "./row.ts";

type Props = {
    /** The accounts of the group that are known, which the list starts with. */
    people: readonly Person[];
    /** How many accounts caused the group. */
    count: number;
    /** Everyone in the group, as far as they are loaded. */
    list: FollowList;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
};

let { people, count, list, domain }: Props = $props();

const app = useApp();

let all = $state(false);
let rows = $state<HTMLElement>();
let footer = $state<HTMLElement>();
/** The place of the first row that the last press of a button asked for. */
let next = 0;

const listed = $derived(
    mergePeople(people, list.ids.map((id) => personOf(id, app.store?.account(id)))),
);
const shown = $derived(all ? listed : listed.slice(0, FIRST_PEOPLE));
const left = $derived(peopleLeft(count, listed.length, shown.length, list.done));
const loading = $derived(left > 0 && all && list.loading);
// After a failure, only those who are known can still be shown.
const hasMore = $derived(
    list.error === undefined ? left > 0 && !loading : listed.length > shown.length,
);

const more = async (): Promise<void> => {
    next = shown.length;
    all = true;
    await tick();
    // What was loaded already is enough for one press. The button stays if there are more pages.
    if (shown.length > next) focusTarget()?.focus({ preventScroll: true });
    else void list.loadMore();
};

const retry = (): void => {
    next = shown.length;
    void list.loadMore();
};

// Where focus goes from a part of the footer that is replaced.
const focusTarget = (): HTMLElement | undefined =>
    rows?.querySelector<HTMLElement>(`:scope > :nth-child(${next + 1})`) ??
        footer?.querySelector<HTMLElement>("button, [tabindex]") ?? rows;
</script>

<div class="notification-accounts">
    <ul class="notification-accounts__list" tabindex="-1" bind:this={rows}>
        {#each shown as person (person.id)}
            {@const relationship = list.relationships === undefined
                ? undefined
                : app.store?.relationship(person.id)}
            <li
                class="notification-accounts__item"
                tabindex="-1"
                {@attach keepFocus(() => rows)}
            >
                <PersonRow who={person} {domain} link inline />
                {#if relationship !== undefined}
                    <div class="notification-accounts__action">
                        <FollowButton account={person} {relationship} small />
                    </div>
                {/if}
            </li>
        {/each}
    </ul>
    <RelationshipsNotice {list} next={rows} />
    <div bind:this={footer}>
        {#if list.error !== undefined}
            <div {@attach keepFocus(focusTarget)}>
                <ErrorState line message="Couldn’t load everyone." onretry={retry} />
            </div>
        {:else if loading}
            <p
                class="notification-accounts__loading"
                tabindex="-1"
                {@attach keepFocus(focusTarget)}
            >
                <Spinner size={16} />
                Loading…
            </p>
        {/if}
        {#if hasMore}
            <div class="notification-accounts__more" {@attach keepFocus(focusTarget)}>
                <Button variant="ghost" size="small" onclick={() => void more()}>
                    {left} more
                </Button>
            </div>
        {/if}
    </div>
</div>

<style>
@layer components {
    .notification-accounts {
        /* The notices start under the faces, not in from a panel's edge. */
        --post-inset: 0;

        padding-block-start: var(--space-1);

        /* Clear of the pressed area of the faces above. */
        @media (pointer: coarse) {
            padding-block-start: var(--space-2);
        }
    }

    .notification-accounts__list {
        margin: 0;
        padding: 0;
        list-style: none;
    }

    /* The name's link covers the item, so it is at least as tall as a target. */
    .notification-accounts__item {
        --avatar-size: var(--size-icon-lg);
        --cover-ring-offset: var(--focus-offset);

        position: relative;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        column-gap: var(--space-2);
        min-height: var(--size-target);

        /* Room between the buttons of two people. */
        &:has(.notification-accounts__action) {
            min-height: var(--size-touch);
            /* A button that goes below stays nearer to its own person. */
            padding-block: var(--space-1);
        }

        /* Beside the face at any text size. Only the button goes below. */
        & > :global(.person) {
            flex-basis: min(4rem, 100% - var(--size-icon-lg) - var(--space-2));
        }
    }

    /* Above the name's link. */
    .notification-accounts__action {
        position: relative;
        flex: none;
        margin-inline-start: auto;
    }

    .notification-accounts__loading {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-height: var(--size-target);
        margin: 0;
        color: var(--muted);
    }

    /* The words of the button start near the faces, not in by its padding. */
    .notification-accounts__more {
        margin-inline-start: calc(-1 * var(--space-2));

        /* Its pressed area stays off the last person. */
        @media (pointer: coarse) {
            margin-block: calc((var(--size-touch) - var(--size-control-sm)) / 2);
        }
    }
}
</style>
