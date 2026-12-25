<script lang="ts">
import X from "@lucide/svelte/icons/x";
import { afterNavigate } from "$app/navigation";
import { ApiError } from "../../api/mod.ts";
import { PageLoad } from "../../load/page-load.svelte.ts";
import type { LoadStatus } from "../../load/task.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import { dialogClosing } from "../../ui/dialog-closing.svelte.ts";
import DialogFrame from "../../ui/dialog-frame.svelte";
import LoadState from "../../ui/load-state.svelte";
import Modal from "../../ui/modal.svelte";
import { counted } from "../../ui/status/labels.ts";
import HistoryVersion from "./history-version.svelte";
import { historyRows, type HistoryTarget, onlyLatest } from "./history.ts";

type Props = {
    target: HistoryTarget;
    /** Called once it has closed and faded out. */
    onClose: () => void;
};

let { target, onClose }: Props = $props();

const app = useApp();
const id = $props.id();

let dialog = $state<HTMLDialogElement>();
const { close, closed } = dialogClosing(() => dialog, () => onClose());

// A link in a version moves the page behind the dialog. The media viewer's entry keeps the path.
afterNavigate(({ from, to }) => {
    if (from?.url != null && from.url.pathname !== to?.url?.pathname) close();
});

const load = new PageLoad({
    key: () => (app.client === undefined ? undefined : target.id),
    scope: () => app.client,
    load: async (key, signal) => {
        try {
            return await app.client?.statuses.history(key, { signal });
        } catch (thrown) {
            if (thrown instanceof ApiError && thrown.status === 404) return undefined;
            throw thrown;
        }
    },
});
// The status region comes once the dialog shows, so a screen reader announces what arrives in it.
let opened = $state(false);

const versions = $derived(load.loaded?.value);
const rows = $derived(historyRows(versions ?? []));
const status = $derived.by((): LoadStatus => {
    if (load.problem?.kind === "failed") return "failed";

    return versions !== undefined || load.problem?.kind === "missing" ? "ready" : "loading";
});
</script>

<!-- The body's minimum keeps the height from jumping as the versions arrive. -->
<Modal
    kind="sheet"
    bind:element={dialog}
    open
    style="--modal-width: 34rem; --dialog-body-min: 12rem"
    aria-labelledby="{id}-title"
    onOpen={() => (opened = true)}
    onclose={closed}
>
    <DialogFrame {id} title="Edit history" bodyLabel="Versions">
        {#snippet actions()}
            <Button
                variant="icon"
                class="history-dialog__close"
                aria-label="Close"
                onclick={close}
            >
                <X size={20} aria-hidden="true" />
            </Button>
        {/snippet}

        {#if opened}
            <div class="history-dialog__status">
                <LoadState
                    {status}
                    onretry={() => load.retry()}
                    loading="Loading…"
                    failed="Couldn't load the edit history."
                >
                    {#if load.problem?.kind === "missing"}
                        <p class="history-dialog__message">This post is no longer available.</p>
                    {:else}
                        <p class="visually-hidden">
                            {counted(rows.length, "version")}
                        </p>
                    {/if}
                </LoadState>
            </div>
        {/if}

        <!-- Outside the status region, so a screen reader announces only the count. -->
        {#if versions !== undefined}
            <ol class="history-dialog__versions" role="list">
                {#each rows as row}
                    <li class="history-dialog__version">
                        <HistoryVersion {...row} {target} />
                    </li>
                {/each}
            </ol>
            {#if onlyLatest(target, versions)}
                <p class="history-dialog__message">
                    This server only has the latest version.
                </p>
            {/if}
        {/if}
    </DialogFrame>
</Modal>

<style>
@layer components {
    /* The 20px X ends on the inset, and its button's box hangs outside. */
    :global(.button.history-dialog__close) {
        margin-inline-end: calc((20px - var(--size-target)) / 2);
    }

    /* As far down as the first version, which takes its place. */
    .history-dialog__status :global(.load-state__text) {
        padding-block: var(--space-3);
    }

    .history-dialog__message {
        margin: 0;
        padding-block: var(--space-3);
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .history-dialog__version {
        padding-block: var(--space-3);
    }

    .history-dialog__version + .history-dialog__version {
        border-block-start: 1px solid var(--border);
    }
}
</style>
