<script lang="ts">
import type { EditorView } from "prosemirror-view";
import { tick } from "svelte";
import { MediaQuery } from "svelte/reactivity";
import { type ComposerTarget, useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import ToastList from "../../ui/toasts.svelte";
import { showPostedOnHome } from "../timeline/posted.ts";
import { ComposerState } from "./composer-state.svelte.ts";
import ComposerBody from "./composer-body.svelte";
import ComposerHeader from "./composer-header.svelte";
import ComposerNotices from "./composer-notices.svelte";
import ComposerTools from "./composer-tools.svelte";
import CountRing from "./count-ring.svelte";
import DraftsPanel from "./drafts-panel.svelte";
import MoreMenu from "./more-menu.svelte";
import ScheduleChip from "./schedule-chip.svelte";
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

let dialog = $state<HTMLDialogElement>();
let view = $state.raw<EditorView>();
let ready = $state(false);
let body = $state<ReturnType<typeof ComposerBody>>();
let tools = $state<ReturnType<typeof ComposerTools>>();
let more = $state<ReturnType<typeof MoreMenu>>();
let header = $state<ReturnType<typeof ComposerHeader>>();
let spoilerOn = $state(false);
let draftsOpen = $state(false);

const composer = new ComposerState({
    app,
    askAlt: true,
    target: () => target,
    setText: (text) => body?.setMarkdown(text),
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

const title = $derived(composer.draft.inReplyToId === null ? "New post" : "Reply");
const otherDrafts = $derived(composer.otherDrafts());
const spoilerShown = $derived(spoilerOn || composer.draft.spoiler !== "");

// The field isn't there to focus until the next render.
const toggleSpoiler = async (): Promise<void> => {
    if (spoilerShown) {
        spoilerOn = false;
        composer.change({ spoiler: "" });

        return;
    }

    spoilerOn = true;
    await body?.focusSpoiler();
};

const togglePoll = (): void => {
    if (composer.draft.poll !== null) {
        composer.removePoll();

        return;
    }

    composer.startPoll();
    void body?.focusPollOption(0);
};

const describe = (): void => {
    composer.dismissAltAsk();
    void body?.describeFirst();
};

// Opens once the editor, or the Markdown field, is there to take focus.
let node: HTMLDialogElement | undefined;
let finished = false;

$effect(() => {
    if (dialog === undefined || !ready || dialog.open) return;

    node = dialog;
    dialog.showModal();
    body?.focus();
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

let pressedBackdrop = false;

const close = (): void => {
    if (!composer.posting) dialog?.close();
};

const openDrafts = (): void => {
    composer.flush();
    draftsOpen = true;
};

// The list may have emptied, which hides the pill.
const closeDrafts = async (): Promise<void> => {
    draftsOpen = false;
    await tick();
    if (otherDrafts.length > 0) header?.focusDrafts();
    else body?.focus();
};
</script>

{#snippet post()}
    <Button
    aria-disabled={composer.disabled}
    aria-busy={composer.posting}
    onclick={() => void composer.post()}
>
        {composer.scheduled ? "Schedule" : "Post"}
    </Button>
{/snippet}

<svelte:window onpagehide={() => composer.flush()} />

<dialog
    bind:this={dialog}
    class="composer-dialog"
    aria-label={title}
    oncancel={(event) => {
        if (composer.posting) event.preventDefault();
    }}
    onkeydown={(event) => {
        // Escape leaves the list, not the dialog. Cancelling the key, not the `cancel` event,
        // since Chrome lets a second Escape through after a cancelled `cancel`.
        if (event.key !== "Escape" || event.isComposing || event.defaultPrevented || !draftsOpen) {
            return;
        }
        // A menu that is open takes the key to close itself.
        if ((event.target as Element).closest(":popover-open") !== null) return;

        event.preventDefault();
        void closeDrafts();
    }}
    onpointerdown={(event) => (pressedBackdrop = event.target === dialog)}
    onclick={ (event) => {
        // A click on the backdrop targets the dialog; a drag out from inside doesn't count.
        if (pressedBackdrop && event.target === dialog) close();
    }}
    onclose={() => finish("closed")}
>
    <ComposerHeader
        bind:this={header}
        {composer}
        {title}
        wide={wide.current}
        draftCount={otherDrafts.length}
        {draftsOpen}
        {post}
        onClose={close}
        onDrafts={() => (draftsOpen ? void closeDrafts() : openDrafts())}
    />

    {#if draftsOpen}
        <DraftsPanel {composer} onBack={() => void closeDrafts()} />
    {:else}
        <ComposerNotices {composer} onDescribe={describe} />

        <ComposerBody
            bind:this={body}
            bind:view
            bind:ready
            {composer}
            replyTo={target.replyTo}
            {spoilerShown}
            onEscape={close}
            onPoll={togglePoll}
            onMedia={() => tools?.pickMedia()}
        />

        {#if composer.draft.scheduledAt !== null}
            <div class="composer-dialog__schedule">
                <ScheduleChip
                    scheduledAt={composer.draft.scheduledAt}
                    disabled={composer.posting}
                    onClear={() => {
                        composer.change({ scheduledAt: null });
                        // The chip's button is gone, which would drop focus to the dialog.
                        more?.focus();
                    }}
/>
            </div>
        {/if}

        <footer class="composer-dialog__footer">
            <ComposerTools
                bind:this={tools}
                {composer}
                {spoilerShown}
                onSpoiler={() => void toggleSpoiler()}
                onPoll={togglePoll}
                onEmoji={(emoji) => body?.insertEmoji(emoji)}
            />
            <MoreMenu bind:this={more} {composer} />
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
    {/if}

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
        --composer-blur: 8px;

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
            backdrop-filter: blur(var(--composer-blur));
            transition:
                opacity var(--duration-base) var(--ease-out),
                backdrop-filter var(--duration-base) var(--ease-out);
        }

        @starting-style {
            &[open]::backdrop {
                opacity: 0;
                backdrop-filter: blur(0);
            }
        }
    }

    .composer-dialog__footer {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-5);
    }

    .composer-dialog__schedule {
        display: flex;
        flex: none;
        padding-inline: var(--space-5);
    }

    .composer-dialog__spacer {
        flex: 1;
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

        .composer-dialog__schedule {
            padding-inline: var(--space-3);
        }

        .composer-dialog__footer {
            padding-inline: var(--space-3);
            flex-wrap: wrap;
            gap: var(--space-2);
            padding-block-end: calc(var(--space-3) + env(safe-area-inset-bottom));
            border-block-start: 1px solid var(--border);
        }
    }
}
</style>
