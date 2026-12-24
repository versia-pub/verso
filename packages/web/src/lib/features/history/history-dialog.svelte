<script lang="ts">
import X from "@lucide/svelte/icons/x";
import { afterNavigate } from "$app/navigation";
import { ApiError } from "../../api/mod.ts";
import { PageLoad } from "../../load/page-load.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import { dialogClosing } from "../../ui/dialog-closing.svelte.ts";
import ListNotice from "../../ui/list-notice.svelte";
import Modal from "../../ui/modal.svelte";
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
const versions = $derived(load.loaded?.value);
const rows = $derived(historyRows(versions ?? []));

// The status region is empty as the dialog opens, so a screen reader announces what arrives.
let opened = $state(false);
let status = $state<HTMLElement>();

// The button goes away with the problem, so focus moves to what says it is loading.
const retry = (): void => {
    status?.focus();
    load.retry();
};
</script>

<Modal
    kind="sheet"
    bind:element={dialog}
    open
    style="--modal-width: 34rem"
    aria-labelledby="{id}-title"
    onOpen={() => (opened = true)}
    onclose={closed}
>
    <div class="history-dialog">
        <header class="history-dialog__header">
            <h2 class="history-dialog__title" id="{id}-title">Edit history</h2>
            <Button
                variant="icon"
                class="history-dialog__close"
                aria-label="Close"
                onclick={close}
            >
                <X size={20} aria-hidden="true" />
            </Button>
        </header>

        <!-- svelte-ignore a11y_no_noninteractive_tabindex: The keyboard scrolls the list, and Safari doesn't focus scrollers. -->
        <div
            class="history-dialog__body"
            role="region"
            aria-label="Versions"
            tabindex="0"
        >
            <div class="history-dialog__status" role="status" tabindex="-1" bind:this={status}>
                {#if load.problem?.kind === "failed"}
                    <ListNotice
                        message="Couldn't load the edit history."
                        action="Try again"
                        onaction={retry}
                    />
                {:else if load.problem?.kind === "missing"}
                    <p class="history-dialog__message">This post is no longer available.</p>
                {:else if versions !== undefined}
                    <p class="visually-hidden">
                        {rows.length} {rows.length === 1 ? "version" : "versions"}
                    </p>
                {:else if opened}
                    <p class="history-dialog__message">Loading…</p>
                {/if}
            </div>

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
        </div>
    </div>
</Modal>

<style>
@layer components {
    .history-dialog {
        --history-dialog-inset: var(--space-5);

        display: grid;
        /* The minimum keeps the height from jumping as the versions arrive. */
        grid-template: "header" auto "body" minmax(12rem, 1fr) / minmax(0, 1fr);
        /* The body scrolls. All of it does when large text leaves the body less than its minimum. */
        min-block-size: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    .history-dialog__header {
        grid-area: header;
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3) var(--history-dialog-inset) var(--space-2);
    }

    .history-dialog__title {
        flex: 1;
        min-inline-size: 0;
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
        overflow-wrap: anywhere;
    }

    /* The 20px X ends on the inset, and its button's box hangs outside. */
    .history-dialog__header :global(.history-dialog__close) {
        margin-inline-end: calc((20px - var(--size-target)) / 2);
    }

    .history-dialog__body {
        grid-area: body;
        min-block-size: 0;
        padding: 0 var(--history-dialog-inset) var(--space-4);
        overflow-y: auto;
        overscroll-behavior: contain;

        /* Inside the dialog, which clips the ring. */
        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }
    }

    /* Focused only from script, after Try again, to say it is loading. */
    .history-dialog__status:focus {
        outline: none;
    }

    .history-dialog__message {
        margin: 0;
        padding-block: var(--space-3);
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .history-dialog__versions {
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .history-dialog__version {
        padding-block: var(--space-3);
    }

    .history-dialog__version + .history-dialog__version {
        border-block-start: 1px solid var(--border);
    }

    @media (width < 43.75em) {
        .history-dialog {
            --history-dialog-inset: var(--space-4);
        }

        .history-dialog__body {
            padding-block-end: calc(var(--space-4) + env(safe-area-inset-bottom));
        }
    }

    /* Too short to pin the header, so it scrolls with the body as one. */
    @media (height < 30em) {
        .history-dialog {
            grid-template-rows: repeat(2, max-content);
        }

        .history-dialog__body {
            overflow-y: visible;
        }
    }
}
</style>
