<script lang="ts">
import type { Status as ApiStatus } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import StatusActionsBar from "../../ui/status/status-actions.svelte";
import StatusClip from "../../ui/status/status-clip.svelte";
import { replyOf, toggleOf } from "../status/app-status.ts";
import { statusExtra } from "./row.ts";

type Props = {
    status: ApiStatus;
};

let { status }: Props = $props();

const app = useApp();

const shown = $derived(status.reblog ?? status);
const extra = $derived(statusExtra(shown));
const reply = $derived(replyOf(app));
const toggle = $derived(toggleOf(app));
</script>

<div class="notification-status">
    <StatusClip status={shown} lines={4} />
    {#if extra !== undefined}
        <p class="notification-status__extra">{extra}</p>
    {/if}
    <div class="notification-status__actions">
        <StatusActionsBar
            status={shown}
            onreply={reply && (() => reply(shown))}
            onboost={toggle && (() => toggle(status, "boost"))}
            onfavourite={toggle && (() => toggle(status, "favourite"))}
            onbookmark={toggle && (() => toggle(status, "bookmark"))}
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
        justify-self: stretch;
        margin-block-start: 0.125rem;
    }
}
</style>
