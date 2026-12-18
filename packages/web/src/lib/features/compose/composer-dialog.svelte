<script lang="ts">
import { tick } from "svelte";
import { MediaQuery } from "svelte/reactivity";
import { type ComposerTarget, useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import Modal from "../../ui/modal.svelte";
import { conceal, reveal, transitionsEnded } from "../../ui/motion.ts";
import ToastList from "../../ui/toasts.svelte";
import { showPosted } from "../timeline/posted.ts";
import { ComposerState } from "./composer-state.svelte.ts";
import ComposerBody from "./composer-body.svelte";
import ComposerHeader from "./composer-header.svelte";
import ComposerNotices from "./composer-notices.svelte";
import ComposerTools from "./composer-tools.svelte";
import { readExtra, writeExtra } from "./composer-height.ts";
import CountRing from "./count-ring.svelte";
import DraftsPanel from "./drafts-panel.svelte";
import type { Insert } from "./inserts.ts";
import MoreMenu from "./more-menu.svelte";
import ResizeGrip from "./resize-grip.svelte";
import ScheduleChip from "./schedule-chip.svelte";
import VisibilityMenu from "./visibility-menu.svelte";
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
const id = $props.id();
const emojiAnchor = `--emoji-${id.replaceAll(/[^a-z0-9]/gi, "")}`;
const wide = new MediaQuery("width >= 43.75em");

let dialog = $state<HTMLDialogElement>();
let ready = $state(false);
/** Whether it has been opened. `ready` may fall when a body is replaced, which must not close it. */
let opened = $state(false);
let body = $state<ReturnType<typeof ComposerBody>>();
let tools = $state<ReturnType<typeof ComposerTools>>();
let more = $state<ReturnType<typeof MoreMenu>>();
let header = $state<ReturnType<typeof ComposerHeader>>();
let spoilerOn = $state(false);
let draftsOpen = $state(false);
/** How many px taller than by default the viewer has made the editor, on a wide screen. */
let extra = $state(readExtra());
/** Whether a body has replaced another, which fades the new one in. The first one doesn't. */
let swapped = $state(false);

const composer = new ComposerState({
    app,
    target: () => target,
    setText: (text) => body?.setMarkdown(text),
    onPosted: (status, accountId) => {
        if (accountId === app.session.currentId) showPosted(app, status);
        dialog?.close();
    },
    onScheduled: () => {
        // After the close, so the page behind the dialog is there to announce it.
        dialog?.close();
        app.toasts.show("Scheduled your post.");
    },
});

const title = $derived(composer.draft.inReplyToId === null ? "New post" : "Reply");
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
        if (
            opener?.isConnected &&
            (active === null || active === document.body || node?.contains(active))
        ) {
            (opener as HTMLElement).focus();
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

const close = (): void => {
    if (!composer.posting) dialog?.close();
};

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
    <Button
    aria-disabled={composer.disabled}
    aria-busy={composer.posting}
    onclick={() => void composer.post()}
>
        {composer.scheduled ? "Schedule" : "Post"}
    </Button>
{/snippet}

<svelte:window onpagehide={() => composer.flush()} />

<Modal
    kind="page"
    bind:element={dialog}
    open={opened}
    class={["composer-dialog", swapped && "composer-dialog--swapped"]}
    aria-label={title}
    style={extra > 0 ? `--composer-editor-extra: ${extra}px` : undefined}
    onOpen={() => {
        node = dialog;
        body?.focus();
    }}
    onDismiss={close}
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
            {spoilerShown}
            onEscape={close}
            onPoll={togglePoll}
            onMedia={() => tools?.pickMedia()}
        />

        {#if composer.draft.scheduledAt !== null}
            <div class="composer-dialog__schedule" in:reveal out:conceal>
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

        <ComposerNotices {composer} onDescribe={describe} />

        <footer class="composer-dialog__footer">
            <ComposerTools
                bind:this={tools}
                {composer}
                anchor={emojiAnchor}
                {spoilerShown}
                onSpoiler={() => void toggleSpoiler()}
                onPoll={togglePoll}
                onEmoji={(emoji) => body?.insertEmoji(emoji)}
                {blocks}
                onBlock={pickBlock}
                editorFocused={() => body?.hasFocus() ?? false}
                onEditor={() => body?.focus()}
            />
            <MoreMenu
                bind:this={more}
                {composer}
                {emojiAnchor}
                {blocks}
                onBlock={pickBlock}
                onEmoji={() => tools?.openEmoji()}
            />
            <VisibilityMenu
                value={composer.draft.visibility}
                onChange={(visibility) => composer.change({ visibility })}
            />
            <CountRing remaining={composer.left} max={composer.limits.characters} />
            {#if wide.current}
                {@render post()}
            {/if}
        </footer>

        {#if wide.current}
            <ResizeGrip bind:value={extra} onCommit={writeExtra} />
        {/if}
    {/if}

    <!-- The page's own list is behind the dialog. -->
    <ToastList toasts={app.toasts} />
</Modal>
