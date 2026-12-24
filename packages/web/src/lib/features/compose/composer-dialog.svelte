<script lang="ts">
import { tick } from "svelte";
import { MediaQuery } from "svelte/reactivity";
import { useApp } from "../../ui/app-context.ts";
import type { ComposerTarget } from "./target.ts";
import Button from "../../ui/button.svelte";
import Modal from "../../ui/modal.svelte";
import { conceal, reveal, transitionsEnded } from "../../ui/motion.ts";
import ToastList from "../../ui/toasts.svelte";
import { ComposerState } from "./composer-state.svelte.ts";
import ComposerBody from "./composer-body.svelte";
import ComposerFooter from "./composer-footer.svelte";
import ComposerHeader from "./composer-header.svelte";
import ComposerNotices from "./composer-notices.svelte";
import DraftsPanel from "./drafts-panel.svelte";
import type { Insert } from "./inserts.ts";
import ScheduleChip from "./schedule-chip.svelte";
// Global, in its own file to keep this one short.
import "./composer-dialog.css";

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
let ready = $state(false);
/** Whether it has been opened. `ready` may fall when a body is replaced, which must not close it. */
let opened = $state(false);
let body = $state<ReturnType<typeof ComposerBody>>();
let footer = $state<ReturnType<typeof ComposerFooter>>();
let header = $state<ReturnType<typeof ComposerHeader>>();
let spoilerOn = $state(false);
let draftsOpen = $state(false);
/** Whether a body has replaced another, which fades the new one in. The first one doesn't. */
let swapped = $state(false);

const composer = new ComposerState({
    app,
    target: () => target,
    setText: (text) => body?.setMarkdown(text),
    onSent: () => dialog?.close(),
});

const title = $derived.by(() => {
    if (composer.edit !== undefined) return "Edit post";

    if (composer.draft.inReplyToId !== null) return "Reply";

    return composer.draft.quotedStatusId === null ? "New post" : "Quote";
});
const blocks = $derived(body?.blocks() ?? []);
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

// Before the menu closes, so the field has focus again when it does.
const pickBlock = (insert: Insert): void => {
    body?.focus();
    insert.run();
};

const describe = (): void => {
    composer.dismissAltAsk();
    void body?.describeFirst();
};

// The button that asked for this goes with its notice, and an empty content warning field closes.
const startOver = async (): Promise<void> => {
    composer.startOver();
    spoilerOn = false;
    await tick();
    body?.focus();
};

// Opens once the editor, or the Markdown field, is there to take focus.
$effect(() => {
    if (ready) opened = true;
});

// The bound dialog is gone by the time of the teardown.
let node: HTMLDialogElement | undefined;
let finished = false;
let gone = false;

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
        if (active === null || active === document.body || node?.contains(active)) {
            if (opener?.isConnected) (opener as HTMLElement).focus();
            // The opener is gone, as a failed post's Edit button is.
            else document.getElementById("main")?.focus({ preventScroll: true });
        }

        if (reason === "removed" || node === undefined) {
            onClose(reason);

            return;
        }

        // The panel fades out first, with nothing in it to reach. A dialog that was replaced
        // meanwhile must not close its successor.
        node.inert = true;
        void transitionsEnded(node).then(() => {
            if (!gone) onClose(reason);
        });
    });
};
$effect(() => () => {
    gone = true;
    finish("removed");
});

// A dialog that replaced this one is built before this one saves, so it reads the draft again.
let closes = app.composer.closes;
$effect(() => {
    if (app.composer.closes === closes) return;

    closes = app.composer.closes;
    composer.reload();
});

// What had focus as saving began, which the inert parts drop and a failed save gives back.
let held: HTMLElement | undefined;
$effect.pre(() => {
    if (composer.saving) {
        held = document.activeElement as HTMLElement;

        return;
    }

    const element = held;
    held = undefined;
    if (element === undefined) return;

    void tick().then(() => {
        const active = document.activeElement;
        // Only if it is still lost, not moved on by the viewer.
        if (active !== null && active !== document.body && active !== node) return;

        // "Save anyway" is gone with its notice.
        if (element.isConnected) element.focus();
        else body?.focus();
    });
});

const close = (): void => dialog?.close();

const openDrafts = (): void => {
    composer.flush();
    swapped = true;
    draftsOpen = true;
};

// The list may have emptied, which hides the pill.
const closeDrafts = async (): Promise<void> => {
    swapped = true;
    draftsOpen = false;
    await tick();
    if (otherDrafts.length > 0) header?.focusDrafts();
    else body?.focus();
};
</script>

{#snippet post()}
    <Button aria-disabled={composer.disabled} onclick={() => composer.post()}>
        {#if composer.edit !== undefined}
            <!-- Both labels hold their room, so the width stays. A hidden one isn't read. -->
            <span class="composer-dialog__save">
                <span
                    class={[
                        "composer-dialog__save-label",
                        composer.saving && "composer-dialog__save-label--hidden",
                    ]}
                >Save</span>
                <span
                    class={[
                        "composer-dialog__save-label",
                        !composer.saving && "composer-dialog__save-label--hidden",
                    ]}
                >Saving…</span>
            </span>
        {:else}
            {composer.scheduled ? "Schedule" : "Post"}
        {/if}
    </Button>
{/snippet}

<svelte:window onpagehide={() => composer.flush()} />

<Modal
    kind="page"
    bind:element={dialog}
    open={opened}
    class={["composer-dialog", swapped && "composer-dialog--swapped"]}
    aria-label={title}
    onOpen={() => {
        node = dialog;
        body?.focus();
    }}
    onDismiss={close}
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
        <ComposerBody
            bind:this={body}
            bind:ready
            {composer}
            replyTo={target.replyTo}
            quoteOf={target.quoteOf}
            {spoilerShown}
            resizable={wide.current}
            onEscape={close}
            onPoll={togglePoll}
            onMedia={() => footer?.pickMedia()}
        />

        {#if composer.draft.scheduledAt !== null}
            <div class="composer-dialog__schedule" in:reveal out:conceal>
                <ScheduleChip
                    scheduledAt={composer.draft.scheduledAt}
                    onClear={() => {
                        composer.change({ scheduledAt: null });
                        // The chip's button is gone, which would drop focus to the dialog.
                        footer?.focusMore();
                    }}
/>
            </div>
        {/if}

        <ComposerNotices {composer} onDescribe={describe} onStartOver={() => void startOver()} />

        <ComposerFooter
            bind:this={footer}
            {composer}
            {spoilerShown}
            onSpoiler={() => void toggleSpoiler()}
            onPoll={togglePoll}
            onEmoji={(emoji) => body?.insertEmoji(emoji)}
            {blocks}
            onBlock={pickBlock}
            editorFocused={() => body?.hasFocus() ?? false}
            onEditor={() => body?.focus()}
            post={wide.current ? post : undefined}
        />
    {/if}

    <!-- The page's own list is behind the dialog. -->
    <ToastList toasts={app.toasts} />
</Modal>
