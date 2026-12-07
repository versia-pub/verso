<script lang="ts">
import X from "@lucide/svelte/icons/x";
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { MediaQuery } from "svelte/reactivity";
import { type ComposerTarget, useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import ToastList from "../../ui/toasts.svelte";
import { showPostedOnHome } from "../timeline/posted.ts";
import AccountPicker from "./account-picker.svelte";
import { ComposerState } from "./composer-state.svelte.ts";
import CountRing from "./count-ring.svelte";
import Editor from "./editor.svelte";
import { suggestionAt } from "./editor/suggest.ts";
import FormatBubble from "./format-bubble.svelte";
import SuggestionList from "./suggestion-list.svelte";
import VisibilityMenu from "./visibility-menu.svelte";

type Props = {
    /** What the draft answers or quotes. */
    target: ComposerTarget;
    /** What had focus when it was opened, which gets it back if the browser doesn't. */
    opener: Element | null;
    /** Called once it has ended: closed by the viewer, or removed with the page still open. */
    onClose: (reason: "closed" | "removed") => void;
};

let { target, opener, onClose }: Props = $props();

const app = useApp();
const wide = new MediaQuery("width >= 43.75em");
const clashAcct = $derived(
    app.session.accounts.find(({ id }) => id === composer.clashWith)?.acct,
);
const title = $derived(target.replyTo === undefined ? "New post" : "Reply");

let dialog = $state<HTMLDialogElement>();
let view = $state.raw<EditorView>();
let editorState = $state.raw<EditorState>();
let focused = $state(false);
let editor = $state<ReturnType<typeof Editor>>();
let list = $state<ReturnType<typeof SuggestionList>>();

const composer = new ComposerState({
    app,
    target: () => target,
    setText: (text) => editor?.setMarkdown(text),
    onPosted: (status, accountId) => {
        if (accountId === app.session.currentId) showPostedOnHome(app, status);
        dialog?.close();
    },
    onScheduled: () => {
        // After the close, so the page behind the dialog is there to announce it.
        dialog?.close();
        app.toasts.show("Scheduled your post.");
    },
});

// Opens once the editor is there to take focus.
let node: HTMLDialogElement | undefined;
let finished = false;

$effect(() => {
    if (dialog === undefined || view === undefined || dialog.open) return;

    node = dialog;
    dialog.showModal();
    view.focus();
});

// Runs once, from the close event or, if the dialog is removed while open, from its teardown.
const finish = (reason: "closed" | "removed"): void => {
    if (finished) return;

    finished = true;
    composer.destroy();

    // Closing moves focus, and a teardown may not set state, as a blur does and `onClose` does.
    queueMicrotask(() => {
        if (node?.open) node.close();
        // Focus may still be in the closed dialog, or lost with a removed one, where the browser can't return it.
        const active = document.activeElement;
        if (
            opener?.isConnected &&
            (active === null || active === document.body || node?.contains(active))
        ) {
            (opener as HTMLElement).focus();
        }
        onClose(reason);
    });
};
$effect(() => () => finish("removed"));

// A dialog that replaced this one is built before this one saves, so it reads the draft again.
let closes = app.composer.closes;
$effect(() => {
    if (app.composer.closes === closes) return;

    closes = app.composer.closes;
    composer.reload();
});

const close = (): void => {
    if (!composer.posting) dialog?.close();
};

// ProseMirror takes every Escape, so the dialog never gets its own close request from the editor.
const closeOnEscape = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.isComposing || !view?.dom.contains(event.target as Node)) {
        return;
    }
    // The suggestion list takes the first Escape.
    if (editorState !== undefined && suggestionAt(editorState) !== undefined) return;

    close();
};
</script>

{#snippet post()}
    <Button
    aria-disabled={composer.disabled}
    aria-busy={composer.posting}
    onclick={() => void composer.post()}
>
        Post
    </Button>
{/snippet}

{#snippet picker()}
    <AccountPicker
    session={app.session}
    value={composer.accountId}
    onChange={(id) => composer.switchAccount(id)}
    disabled={composer.posting}
/>
{/snippet}

<svelte:window onpagehide={() => composer.flush()} />

<dialog
    bind:this={dialog}
    class="composer-dialog"
    aria-label={title}
    oncancel={(event) => {
        if (composer.posting) event.preventDefault();
    }}
    onclose={() => finish("closed")}
>
    <header class="composer-dialog__header">
        {#if wide.current}
            <h2 class="composer-dialog__title">{title}</h2>
            {@render picker()}
            <button
                type="button"
                class="composer-dialog__close"
                aria-label="Close"
                aria-disabled={composer.posting}
                onclick={close}
            >
                <X size={20} aria-hidden="true" />
            </button>
        {:else}
            <Button variant="soft" aria-disabled={composer.posting} onclick={close}>Cancel</Button>
            <div class="composer-dialog__picker">{@render picker()}</div>
            {@render post()}
        {/if}
    </header>

    <div role="status">
        {#if clashAcct !== undefined}
            <div class="composer-dialog__clash">
                <p class="composer-dialog__clash-text">@{clashAcct} has a draft for this already.</p>
                <Button variant="soft" onclick={() => composer.resolveClash(false)}>Replace it</Button>
                <Button variant="soft" onclick={() => composer.resolveClash(true)}>Keep both</Button>
            </div>
        {/if}
    </div>

    <div class="composer-dialog__body" onkeydowncapture={closeOnEscape}>
        {#if target.replyTo !== undefined}
            <p class="composer-dialog__reply">Replying to @{target.replyTo.account.acct}</p>
        {/if}
        <Editor
            bind:this={editor}
            bind:view
            bind:editorState
            bind:focused
            initial={composer.draft.text}
            locked={composer.posting}
            onChange={(text) => composer.change({ text })}
            onSubmit={() => {
                void composer.post();

                return true;
            }}
            onSuggestionKey={(event) => list?.handleKey(event) ?? false}
        />
        <FormatBubble {view} {editorState} {focused} />
        <SuggestionList bind:this={list} {view} {editorState} suggestions={composer.suggestions} />
    </div>

    <footer class="composer-dialog__footer">
        <VisibilityMenu
            value={composer.draft.visibility}
            onChange={(visibility) => composer.change({ visibility })}
        />
        <span class="composer-dialog__spacer"></span>
        <CountRing remaining={composer.left} max={composer.limits.characters} />
        {#if wide.current}
            {@render post()}
        {/if}
    </footer>

    <!-- The page's own list is behind the dialog. -->
    <ToastList toasts={app.toasts} />
</dialog>

<style>
@layer components {
    .composer-dialog {
        /* Toasts sit above the bottom bar. */
        --app-shell-bottom: calc(env(safe-area-inset-bottom) + 3rem);
        /* The main column's maximum width, which the app shell sets in its grid. */
        --composer-width: 42.5rem;
        /* The gap above and below the panel, which a taller editor can't take. */
        --composer-gap: 3.5rem;

        width: min(var(--composer-width), calc(100% - 2 * var(--space-4)));
        max-width: none;
        max-height: calc(100dvh - 2 * var(--composer-gap));
        margin: var(--composer-gap) auto auto;
        padding: 0;
        border: 1px solid var(--border);
        border-radius: var(--radius-xl);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--shadow-pop);
        overflow: hidden;

        &[open] {
            display: flex;
            flex-direction: column;
        }

        &::backdrop {
            background: var(--scrim);
        }
    }

    .composer-dialog__header,
    .composer-dialog__footer {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-5);
    }

    .composer-dialog__title {
        margin: 0;
        margin-inline-end: var(--space-2);
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
    }

    .composer-dialog__close {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: var(--size-target);
        height: var(--size-target);
        margin-inline-start: auto;
        padding: 0;
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:not([aria-disabled="true"]):active {
            scale: var(--scale-press);
        }

        &[aria-disabled="true"] {
            opacity: var(--opacity-disabled);
            cursor: default;
        }
    }

    .composer-dialog__picker {
        display: flex;
        flex: 1;
        justify-content: center;
        min-width: 0;
    }

    .composer-dialog__body {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-3);
        align-content: start;
        min-height: 12rem;
        padding: var(--space-2) var(--space-5);
        overflow-y: auto;
        overscroll-behavior: contain;

        & :global(.ProseMirror) {
            max-height: none;
            min-height: 8rem;
        }
    }

    .composer-dialog__reply {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .composer-dialog__clash {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2) var(--space-3);
        padding: var(--space-3) var(--space-5);
        border-block: 1px solid var(--border);
        background: var(--soft);
    }

    .composer-dialog__clash-text {
        flex: 1 1 16rem;
        margin: 0;
        font-size: var(--text-meta);
    }

    .composer-dialog__spacer {
        flex: 1;
    }

    @media (hover: hover) {
        .composer-dialog__close:hover {
            background: var(--soft);
        }
    }

    @media (width < 43.75em) {
        .composer-dialog {
            width: 100%;
            height: 100dvh;
            max-height: none;
            margin: 0;
            border: 0;
            border-radius: 0;
            box-shadow: none;
        }

        .composer-dialog__header,
        .composer-dialog__footer {
            padding-inline: var(--space-3);
        }

        .composer-dialog__header {
            gap: var(--space-2);
        }

        .composer-dialog__body {
            padding-inline: var(--space-4);
        }

        .composer-dialog__clash {
            padding-inline: var(--space-4);
        }

        .composer-dialog__footer {
            padding-block-end: calc(var(--space-3) + env(safe-area-inset-bottom));
            border-block-start: 1px solid var(--border);
        }
    }
}
</style>
