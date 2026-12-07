<script lang="ts">
import type { Status } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Avatar from "../../ui/avatar.svelte";
import Button from "../../ui/button.svelte";
import { createAutosave } from "./autosave.ts";
import CountRing from "./count-ring.svelte";
import { remaining } from "./count.ts";
import { deviceStore, type Draft, draftIdFor, emptyDraft, listDrafts } from "./drafts.ts";
import Editor from "./editor.svelte";
import FormatBubble from "./format-bubble.svelte";
import { composeLimits } from "./limits.ts";
import { replyPrefill } from "./reply.ts";
import { canSubmit, submit } from "./submit.ts";
import SuggestionList from "./suggestion-list.svelte";
import { Suggestions } from "./suggestions.ts";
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
// The page remakes the composer when the account changes, so the draft is always this account's.
const accountId = app.session.currentId ?? "";

const store = deviceStore();

const startDraft = (): Draft => {
    const id = draftIdFor({
        ...(replyTo && { replyTo: replyTo.id }),
        ...(quoteOf && { quoteOf: quoteOf.id }),
    });
    let saved: Draft | undefined;
    try {
        saved = listDrafts(store, accountId).find((draft) => draft.id === id);
    } catch {
        app.toasts.show("Couldn't open your saved draft.", "error");
    }
    if (saved !== undefined) return saved;

    const { text, visibility } = replyPrefill(
        replyTo,
        accountId,
        app.session.account?.source.privacy ?? "public",
    );

    return {
        ...emptyDraft(visibility),
        id,
        text,
        inReplyToId: replyTo?.id ?? null,
        quotedStatusId: quoteOf?.id ?? null,
    };
};

let draft = $state.raw(startDraft());
let view = $state.raw<EditorView>();
let editorState = $state.raw<EditorState>();
let focused = $state(false);
let posting = $state(false);
let editor = $state<ReturnType<typeof Editor>>();
let list = $state<ReturnType<typeof SuggestionList>>();

let warned = false;
const autosave = createAutosave({
    store,
    accountId,
    onError: () => {
        if (warned) return;
        warned = true;
        app.toasts.show("Couldn't keep your draft on this device.", "error");
    },
});

const limits = $derived(composeLimits(app.instance));
const suggestions = $derived(app.client && new Suggestions(app.client));
const left = $derived(remaining(draft.text, draft.spoiler, limits.characters));
const disabled = $derived(posting || !canSubmit(draft, limits));
const account = $derived(app.session.account);

const change = (changes: Partial<Draft>): void => {
    draft = { ...draft, ...changes };
    autosave.schedule(draft);
};

const post = async (): Promise<void> => {
    const { client } = app;
    if (client === undefined || disabled) return;

    posting = true;
    let posted: Status | undefined;

    try {
        const result = await submit(client.statuses, draft);

        draft = {
            ...emptyDraft(draft.visibility),
            id: draft.id,
            inReplyToId: draft.inReplyToId,
            quotedStatusId: draft.quotedStatusId,
        };
        autosave.schedule(draft);
        autosave.flush();
        editor?.setMarkdown("");

        if (result.kind === "posted") posted = result.status;
        else app.toasts.show("Scheduled your post.");
    } catch (error) {
        const reason = error instanceof Error && error.message !== "" ? `: ${error.message}` : "";
        app.toasts.show(`Couldn't post${reason}`, "error");
    } finally {
        posting = false;
    }

    if (posted !== undefined && !destroyed) onPosted?.(posted);
};

let destroyed = false;
$effect(() => () => {
    destroyed = true;
});
$effect(() => () => autosave.flush());
</script>

<svelte:window onpagehide={() => autosave.flush()} />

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
            initial={draft.text}
            locked={posting}
            onChange={(text) => change({ text })}
            onSubmit={() => {
                void post();

                return true;
            }}
            onSuggestionKey={(event) => list?.handleKey(event) ?? false}
        />
        <FormatBubble {view} {editorState} {focused} />
        <SuggestionList bind:this={list} {view} {editorState} {suggestions} />
        <div class="composer-inline__footer">
            <VisibilityMenu
                value={draft.visibility}
                onChange={(visibility) => change({ visibility })}
            />
            <span class="composer-inline__spacer"></span>
            <CountRing remaining={left} max={limits.characters} />
            <Button aria-disabled={disabled} aria-busy={posting} onclick={() => void post()}>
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

    .composer-inline__spacer {
        flex: 1;
    }
}
</style>
