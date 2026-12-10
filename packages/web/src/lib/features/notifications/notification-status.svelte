<script lang="ts">
import type { Status as ApiStatus } from "../../api/mod.ts";
import { actionTarget, type StatusAction, type StatusActions } from "../../store/actions.ts";
import { actionError } from "../../ui/status/labels.ts";
import StatusActionsBar from "../../ui/status/status-actions.svelte";
import StatusClip from "../../ui/status/status-clip.svelte";
import { statusExtra } from "./row.ts";

type Props = {
    status: ApiStatus;
    /** Makes the boost, favourite and bookmark buttons work. They are off without it. */
    actions?: StatusActions;
    /** Called with the status a reply answers. The reply button is off without it. */
    onreply?: (status: ApiStatus) => void;
    /** Shows a message when an action fails. */
    toast: (message: string) => void;
};

let { status, actions, onreply, toast }: Props = $props();

const shown = $derived(status.reblog ?? status);
const extra = $derived(statusExtra(shown));

// Acts on the status a boost shows, and tells the viewer if the server refused.
const toggle = (action: StatusAction): void => {
    const { id, wasOn } = actionTarget(status, action);

    actions?.toggle(id, action).catch(() => toast(actionError(action, wasOn)));
};
</script>

<div class="notification-status">
    <StatusClip status={shown} lines={4} />
    {#if extra !== undefined}
        <p class="notification-status__extra">{extra}</p>
    {/if}
    <div class="notification-status__actions">
        <StatusActionsBar
            status={shown}
            onreply={onreply && (() => onreply(shown))}
            onboost={actions && (() => toggle("boost"))}
            onfavourite={actions && (() => toggle("favourite"))}
            onbookmark={actions && (() => toggle("bookmark"))}
        />
    </div>
</div>

<style>
@layer components {
    .notification-status {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-1);
        justify-items: start;
        min-width: 0;
        width: 100%;
    }

    .notification-status__extra {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    /* The 44px target reaches 6px above the 32px buttons, 2px past the gap, so it stays off the text. */
    .notification-status__actions {
        margin-block-start: 0.125rem;
    }
}
</style>
