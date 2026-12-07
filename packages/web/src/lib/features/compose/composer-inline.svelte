<script lang="ts">
import Maximize2 from "@lucide/svelte/icons/maximize-2";
import type { Status } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Avatar from "../../ui/avatar.svelte";
import Button from "../../ui/button.svelte";
import { ComposerState } from "./composer-state.svelte.ts";
import CountRing from "./count-ring.svelte";
import Editor from "./editor.svelte";
import FormatBubble from "./format-bubble.svelte";
import { draftSummary } from "./media-labels.ts";
import SuggestionList from "./suggestion-list.svelte";
import VisibilityMenu from "./visibility-menu.svelte";
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

type Props = {
    /** The status this answers. */
    replyTo?: Status;
    /** The status this quotes. */
    quoteOf?: Status;
    /** Called with the status once the server has taken it. */
    onPosted?: (status: Status) => void;
};

let { replyTo, quoteOf, onPosted }: Props = $props();

const app = useApp();

let view = $state.raw<EditorView>();
let editorState = $state.raw<EditorState>();
let focused = $state(false);
let editor = $state<ReturnType<typeof Editor>>();
let list = $state<ReturnType<typeof SuggestionList>>();

// The page remakes the composer when the account changes, so the draft is always this account's.
const composer = new ComposerState({
    app,
    target: () => ({ replyTo, quoteOf }),
    setText: (text) => editor?.setMarkdown(text),
    onPosted: (status) => onPosted?.(status),
    onScheduled: () => app.toasts.show("Scheduled your post."),
});
const account = $derived(app.session.account);
const summary = $derived(draftSummary(composer.draft));

// The full editor edits the same draft, so what it saved is read again when it closes.
let closes = app.composer.closes;
$effect(() => {
    if (app.composer.closes === closes) return;

    closes = app.composer.closes;
    composer.reload();
});

// Saves on leaving the editor, so the full editor opened next reads what was typed.
$effect(() => {
    if (!focused) composer.flush();
});
$effect(() => () => composer.destroy());

const openFull = (): void => {
    composer.flush();
    app.composer.open();
};
</script>

<svelte:window onpagehide={() => composer.flush()} />

<div class="composer-inline" role="group" aria-label="New post">
    <Avatar
        name={account?.display_name || account?.acct || ""}
        src={account?.avatar_static}
    />
    <div class="composer-inline__main">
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
        {#if summary !== ""}
            <p class="composer-inline__summary">
                {summary}
                <button type="button" class="composer-inline__link" onclick={openFull}>
                    Open in the full editor
                </button>
            </p>
        {/if}
        <div class="composer-inline__footer">
            <VisibilityMenu
                value={composer.draft.visibility}
                onChange={(visibility) => composer.change({ visibility })}
            />
            <span class="composer-inline__spacer"></span>
            <button
                type="button"
                class="composer-inline__expand"
                aria-label="Open the full editor"
                onclick={openFull}
            >
                <Maximize2 size={18} aria-hidden="true" />
            </button>
            <CountRing remaining={composer.left} max={composer.limits.characters} />
            <Button
                aria-disabled={composer.disabled}
                aria-busy={composer.posting}
                onclick={() => void composer.post()}
            >
                Post
            </Button>
        </div>
    </div>
</div>

<style>
@layer components {
    .composer-inline {
        --size-avatar: var(--post-avatar);

        display: flex;
        gap: var(--post-gap);
        /* Lines up with the posts below, which run past the sheet's padding. */
        margin-inline: calc(-1 * var(--sheet-inset, var(--space-5)));
        padding: 0 var(--post-inset) var(--space-4);
    }

    .composer-inline__main {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-3);
        align-content: start;
        min-width: 0;
    }

    .composer-inline__footer {
        display: flex;
        align-items: center;
        gap: var(--space-3);
    }

    .composer-inline__summary {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0 var(--space-3);
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .composer-inline__link {
        min-height: 24px;
        padding: 0;
        border: 0;
        background: none;
        color: var(--link);
        font: inherit;
        text-decoration: underline;
        cursor: pointer;
    }

    .composer-inline__spacer {
        flex: 1;
    }

    .composer-inline__expand {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: var(--size-target);
        height: var(--size-target);
        padding: 0;
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--muted);
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:active {
            scale: var(--scale-press);
        }
    }

    @media (hover: hover) {
        .composer-inline__expand:hover {
            background: var(--soft);
            color: var(--text);
        }
    }
}
</style>
