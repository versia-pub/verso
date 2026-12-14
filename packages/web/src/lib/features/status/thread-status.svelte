<script lang="ts">
import type { TransitionConfig } from "svelte/transition";
import type { Status as ApiStatus } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import { collapse } from "../../ui/motion.ts";
import Status from "../../ui/status/status.svelte";
import StatusBoost from "../../ui/status/status-boost.svelte";
import { parentToShow } from "../../ui/status/thread.ts";
import { domainOf, instanceIconOf, replyOf, toggleOf } from "./app-status.ts";

type Props = {
    status: ApiStatus;
    /** Whether the status replies to the one the row above shows, so no parent is shown. */
    joinAbove?: boolean;
    /** Whether the row below replies to this status. */
    joinBelow?: boolean;
    /** What the ages are measured against. */
    now?: Date;
    /** Whether the parent of a status that isn't joined to it is shown above. Off where it is on the page. */
    showParent?: boolean;
    /** Whether it is the post the page is about. */
    focal?: boolean;
    /** Whether a line says it is pinned to its author's profile. */
    pinned?: boolean;
};

let {
    status,
    joinAbove = false,
    joinBelow = false,
    now,
    showParent = true,
    focal = false,
    pinned = false,
}: Props = $props();

const app = useApp();
const boostId = $props.id();
const parentId = $derived(showParent ? parentToShow(status, joinAbove) : null);
const parent = $derived(parentId === null ? undefined : app.store?.status(parentId));
const parentGone = $derived(parentId !== null && (app.store?.missing(parentId) ?? false));
const booster = $derived(status.reblog === null ? undefined : status.account);
const domain = $derived(domainOf(app));
const instanceIcon = $derived(instanceIconOf(app));
const viewerId = $derived(app.session.currentId);
const reply = $derived(replyOf(app));
const toggle = $derived(toggleOf(app));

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

{#if parent !== undefined}
    <div class="thread-status__parent" in:arrive>
        {#if booster !== undefined}
            <StatusBoost id={boostId} {booster} {viewerId} />
        {/if}
        <Status
            status={parent}
            {domain}
            {instanceIcon}
            {now}
            {viewerId}
            joinBelow
            onreply={reply && (() => reply(parent))}
            onfavourite={toggle && (() => toggle(parent, "favourite"))}
            onboost={toggle && (() => toggle(parent, "boost"))}
            onbookmark={toggle && (() => toggle(parent, "bookmark"))}
        />
    </div>
{/if}
<Status
    {status}
    {domain}
    {instanceIcon}
    {now}
    {viewerId}
    {parentGone}
    {focal}
    {pinned}
    boostLine={parent === undefined}
    aria-describedby={parent !== undefined && booster !== undefined ? boostId : undefined}
    joinAbove={joinAbove || parent !== undefined}
    {joinBelow}
    onreply={reply && (() => reply(status.reblog ?? status))}
    onfavourite={toggle && (() => toggle(status, "favourite"))}
    onboost={toggle && (() => toggle(status, "boost"))}
    onbookmark={toggle && (() => toggle(status, "bookmark"))}
/>
