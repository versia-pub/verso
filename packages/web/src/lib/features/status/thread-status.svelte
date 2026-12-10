<script lang="ts">
import type { TransitionConfig } from "svelte/transition";
import type { Status as ApiStatus } from "../../api/mod.ts";
import { actionTarget, type StatusAction, type StatusActions } from "../../store/actions.ts";
import type { StatusLookup } from "../../store/lookup.ts";
import type { StoreState } from "../../store/state.svelte.ts";
import { collapse } from "../../ui/motion.ts";
import { actionError } from "../../ui/status/labels.ts";
import Status from "../../ui/status/status.svelte";
import StatusBoost from "../../ui/status/status-boost.svelte";
import { parentToShow } from "../../ui/status/thread.ts";

type Props = {
    status: ApiStatus;
    /** Where the status and its parent are looked up. */
    store: StoreState;
    /** Fetches the parent of a reply. A parent the store lacks isn't shown without it. */
    lookup?: StatusLookup;
    /** Whether the status replies to the one the row above shows, so no parent is shown. */
    joinAbove?: boolean;
    /** Whether the row below replies to this status. */
    joinBelow?: boolean;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    /** The instance's icon, shown beside the domain of a local account. */
    instanceIcon?: string;
    /** What the ages are measured against. */
    now?: Date;
    /** The signed-in account's id. */
    viewerId?: string;
    /** Makes the favourite, boost and bookmark buttons work. They are off without it. */
    actions?: StatusActions;
    /** Called with the status a reply answers. The reply buttons are off without it. */
    onreply?: (status: ApiStatus) => void;
    /** Shows a message when one of those fails. */
    toast: (message: string) => void;
};

let {
    status,
    store,
    lookup,
    joinAbove = false,
    joinBelow = false,
    domain,
    instanceIcon,
    now,
    viewerId,
    actions,
    onreply,
    toast,
}: Props = $props();

const boostId = $props.id();
const parentId = $derived(parentToShow(status, joinAbove));
const parent = $derived(parentId === null ? undefined : store.status(parentId));
const parentGone = $derived(parentId !== null && store.missing(parentId));
const booster = $derived(status.reblog === null ? undefined : status.account);

$effect(() => {
    if (parentId !== null) lookup?.want(parentId);
});

// Opens from the boost line the reply gives up, less the padding it gains, so the reply only
// moves down.
const arrive = (node: HTMLElement): TransitionConfig => {
    const line = node.querySelector<HTMLElement>(":scope > .status-boost");

    return collapse(node, {
        from: line === null
            ? "0px"
            : `calc(${getComputedStyle(line).height} - var(--space-4) + var(--space-2))`,
    });
};

// Acts on the status a boost shows, and tells the viewer if the server refused.
const toggle = (target: ApiStatus, action: StatusAction): void => {
    const { id, wasOn } = actionTarget(target, action);

    actions?.toggle(id, action).catch(() => toast(actionError(action, wasOn)));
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
            onreply={onreply && (() => onreply(parent))}
            onfavourite={actions && (() => toggle(parent, "favourite"))}
            onboost={actions && (() => toggle(parent, "boost"))}
            onbookmark={actions && (() => toggle(parent, "bookmark"))}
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
    boostLine={parent === undefined}
    aria-describedby={parent !== undefined && booster !== undefined ? boostId : undefined}
    joinAbove={joinAbove || parent !== undefined}
    {joinBelow}
    onreply={onreply && (() => onreply(status.reblog ?? status))}
    onfavourite={actions && (() => toggle(status, "favourite"))}
    onboost={actions && (() => toggle(status, "boost"))}
    onbookmark={actions && (() => toggle(status, "bookmark"))}
/>
