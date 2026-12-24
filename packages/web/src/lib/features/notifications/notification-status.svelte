<script lang="ts">
import type { Status as ApiStatus } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import { keepRowFocus } from "../../ui/keep-focus.ts";
import StatusActionsBar from "../../ui/status/status-actions.svelte";
import StatusCompact from "../../ui/status/status-compact.svelte";
import { menuOnRightClick } from "../../ui/status/tap.ts";
import { domainOf, quoteOf, replyOf, toggleOf } from "../status/app-status.ts";
import StatusMenu from "../status/status-menu.svelte";

type Props = {
    status: ApiStatus;
};

let { status }: Props = $props();

const app = useApp();

const shown = $derived(status.reblog ?? status);
const reply = $derived(replyOf(app));
const toggle = $derived(toggleOf(app));

let actions = $state<StatusActionsBar>();

const openMenu = (x: number, y: number): void => actions?.openAt(x, y);
</script>

{#snippet menu()}
    <StatusMenu {status} />
{/snippet}

<div class="notification-status" {@attach keepRowFocus} {@attach menuOnRightClick(openMenu)}>
    <StatusCompact status={shown} domain={domainOf(app)} lines={4} head={false} />
    <div class="notification-status__actions">
        <StatusActionsBar
            bind:this={actions}
            {menu}
            status={shown}
            onreply={reply && (() => reply(shown))}
            onboost={toggle && (() => toggle(status, "boost"))}
            onquote={quoteOf(app, status)}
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
        min-width: 0;
        width: 100%;
    }

    /* The 44px target reaches 6px above the 32px buttons, 2px past the gap, so it stays off the text. */
    .notification-status__actions {
        margin-block-start: 0.125rem;
    }
}
</style>
