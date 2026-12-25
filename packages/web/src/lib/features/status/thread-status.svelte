<script lang="ts">
import type { TransitionConfig } from "svelte/transition";
import type { Status as ApiStatus } from "../../api/mod.ts";
import type { OutboxPost } from "../../app/outbox.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import { collapse } from "../../ui/motion.ts";
import Status from "../../ui/status/status.svelte";
import StatusBoost from "../../ui/status/status-boost.svelte";
import { parentToShow } from "../../ui/status/thread.ts";
import { domainOf, quoteOf, reactOf, replyOf, toggleOf, voteOf } from "./app-status.ts";
import PendingFooter from "./pending-footer.svelte";
import ReactionPicker from "./reaction-picker.svelte";
import StatusMenu from "./status-menu.svelte";

type Props = {
    status: ApiStatus;
    /** Whether the status replies to the one the row above shows, so no parent is shown. */
    joinAbove?: boolean;
    /** Whether the row below replies to this status. */
    joinBelow?: boolean;
    /** Whether the parent of a status that isn't joined to it is shown above. Off where it is on the page. */
    showParent?: boolean;
    /** Whether it is the post the page is about. */
    focal?: boolean;
    /** Whether its reply line shows. */
    replyShown?: boolean;
    /** Whether a line says it is pinned to its author's profile. */
    pinned?: boolean;
    /** The unsent post `status` is a preview of, which has its state in place of actions. */
    pending?: OutboxPost;
};

let {
    status,
    joinAbove = false,
    joinBelow = false,
    showParent = true,
    focal = false,
    replyShown = true,
    pinned = false,
    pending,
}: Props = $props();

const app = useApp();
const boostId = $props.id();
const parentId = $derived(showParent ? parentToShow(status, joinAbove) : null);
const parent = $derived(parentId === null ? undefined : app.store?.status(parentId));
const parentGone = $derived(parentId !== null && (app.store?.missing(parentId) ?? false));
const booster = $derived(status.reblog === null ? undefined : status.account);
const domain = $derived(domainOf(app));
const viewerId = $derived(app.session.currentId);
const reply = $derived(replyOf(app));
const toggle = $derived(toggleOf(app));
const vote = $derived(voteOf(app));
const react = $derived(reactOf(app));

$effect(() => {
    if (parentId !== null) app.lookup?.want(parentId);
});

// Opens from the boost line the reply gives up, less the padding it gains, so the reply only
// moves down.
const arrive = (node: HTMLElement): TransitionConfig => {
    const line = node.querySelector<HTMLElement>(":scope > .status-line");

    return collapse(node, {
        from: line === null
            ? "0px"
            : `calc(${getComputedStyle(line).height} - var(--space-4) + var(--space-2))`,
    });
};
</script>

{#snippet pendingFooter()}
    {#if pending !== undefined}
        <PendingFooter post={pending} />
    {/if}
{/snippet}

{#snippet menu()}
    <StatusMenu {status} {focal} />
{/snippet}

{#snippet reactionPicker()}
    <ReactionPicker {status} />
{/snippet}

{#if parent !== undefined}
    <div class="thread-status__parent" in:arrive>
        {#snippet parentMenu()}
            <StatusMenu status={parent} />
        {/snippet}

        {#snippet parentPicker()}
            <ReactionPicker status={parent} />
        {/snippet}

        {#if booster !== undefined}
            <StatusBoost id={boostId} {booster} {viewerId} />
        {/if}
        <Status
            status={parent}
            {domain}
            {viewerId}
            joinBelow
            onreply={reply && (() => reply(parent))}
            onfavourite={toggle && (() => toggle(parent, "favourite"))}
            onboost={toggle && (() => toggle(parent, "boost"))}
            onquote={quoteOf(app, parent)}
            onbookmark={toggle && (() => toggle(parent, "bookmark"))}
            onvote={vote && ((choices) => vote(parent, choices))}
            onreact={react && ((reaction) => react(parent, reaction, !reaction.me))}
            reactionPicker={react && parentPicker}
            onhistory={() => app.history.open(parent.reblog ?? parent)}
            menu={parentMenu}
        />
    </div>
{/if}
<Status
    {status}
    {domain}
    {viewerId}
    {parentGone}
    {focal}
    {replyShown}
    {pinned}
    boostLine={parent === undefined}
    aria-describedby={parent !== undefined && booster !== undefined ? boostId : undefined}
    joinAbove={joinAbove || parent !== undefined}
    {joinBelow}
    onreply={pending === undefined && reply ? () => reply(status.reblog ?? status) : undefined}
    onfavourite={pending === undefined && toggle ? () => toggle(status, "favourite") : undefined}
    onboost={pending === undefined && toggle ? () => toggle(status, "boost") : undefined}
    onquote={pending === undefined ? quoteOf(app, status) : undefined}
    onbookmark={pending === undefined && toggle ? () => toggle(status, "bookmark") : undefined}
    onvote={pending === undefined && vote ? (choices) => vote(status, choices) : undefined}
    onreact={pending === undefined && react
        ? (reaction) => react(status, reaction, !reaction.me)
        : undefined}
    reactionPicker={pending === undefined && react ? reactionPicker : undefined}
    onhistory={pending === undefined ? () => app.history.open(status.reblog ?? status) : undefined}
    footer={pending === undefined ? undefined : pendingFooter}
    menu={pending === undefined ? menu : undefined}
/>
