<script lang="ts">
import ArrowLeft from "@lucide/svelte/icons/arrow-left";
import Trash2 from "@lucide/svelte/icons/trash-2";
import { tick } from "svelte";
import { ApiError, type Client, type Status } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import type { ComposerState } from "./composer-state.svelte.ts";
import type { Draft } from "./drafts.ts";
import { draftExcerpt, draftKind } from "./draft-list.ts";

type Props = {
    composer: ComposerState;
    /** Called to go back to the post. */
    onBack: () => void;
};

let { composer, onBack }: Props = $props();

const app = useApp();
const id = $props.id();
const titleId = `${id}-title`;

const kinds = { reply: "Reply", quote: "Quote", post: "Post" } as const;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

let heading = $state<HTMLElement>();
let back = $state<HTMLButtonElement>();
let list = $state<HTMLElement>();
let busy = $state<string>();
let gone = false;
let announcement = $state("");

const drafts = $derived(composer.otherDrafts());

$effect(() => {
    heading?.focus();
});
$effect(() => () => {
    gone = true;
});

const savedAt = (iso: string): string => {
    const date = new Date(iso);

    return Number.isNaN(date.getTime()) ? "" : dateFormat.format(date);
};

const start = (excerpt: string): string => {
    const chars = [...excerpt];

    return chars.length > 40 ? `${chars.slice(0, 40).join("").trimEnd()}…` : excerpt;
};

/** The status `statusId`, or nothing if it is gone. */
const fetchStatus = async (
    client: Client,
    statusId: string | null,
): Promise<Status | undefined> => {
    if (statusId === null) return undefined;

    try {
        return await client.statuses.get(statusId);
    } catch (error) {
        if (error instanceof ApiError && error.status === 404) return undefined;

        throw error;
    }
};

const pick = async (draft: Draft): Promise<void> => {
    if (busy !== undefined) return;

    composer.flush();

    // The draft is kept under this account, which may not be the current one.
    const target = { draftId: draft.id, accountId: composer.accountId };
    if (draft.inReplyToId === null && draft.quotedStatusId === null) {
        app.composer.open(target);

        return;
    }

    const { client } = composer;
    if (client === undefined) {
        app.toasts.show("Couldn't open the draft.", "error");

        return;
    }

    busy = draft.id;

    try {
        const [replyTo, quoteOf] = await Promise.all([
            fetchStatus(client, draft.inReplyToId),
            fetchStatus(client, draft.quotedStatusId),
        ]);
        if (gone) return;

        app.composer.open({
            ...target,
            ...(replyTo && { replyTo }),
            ...(quoteOf && { quoteOf }),
        });
    } catch {
        if (!gone) app.toasts.show("Couldn't open the draft.", "error");
    } finally {
        busy = undefined;
    }
};

// The next row takes the focus, or the one before it, or else Back.
const remove = async (draft: Draft, index: number): Promise<void> => {
    if (busy !== undefined) return;

    composer.deleteDraft(draft.id);
    announcement = "Draft deleted.";
    await tick();

    const picks = list?.querySelectorAll<HTMLElement>(".drafts-panel__pick") ?? [];
    (picks[Math.min(index, picks.length - 1)] ?? back)?.focus();
};
</script>

<section class="drafts-panel" aria-labelledby={titleId}>
    <div class="drafts-panel__header">
        <button bind:this={back} type="button" class="drafts-panel__back" onclick={onBack}>
            <ArrowLeft size={20} aria-hidden="true" />
            Back
        </button>
        <h3 bind:this={heading} id={titleId} class="drafts-panel__title" tabindex="-1">Drafts</h3>
    </div>

    <p class="visually-hidden" role="status">{announcement}</p>

    {#if drafts.length === 0}
        <p class="drafts-panel__empty">No other drafts.</p>
    {:else}
        <ul bind:this={list} class="drafts-panel__list">
            {#each drafts as draft, index (draft.id)}
                {@const excerpt = draftExcerpt(draft)}
                <li class="drafts-panel__item">
                    <button
                        type="button"
                        class="drafts-panel__pick"
                        aria-busy={busy === draft.id}
                        aria-disabled={busy !== undefined}
                        onclick={() => void pick(draft)}
                    >
                        <span class="drafts-panel__kind">{kinds[draftKind(draft)]}</span>
                        <span class="drafts-panel__excerpt">{excerpt}</span>
                        <time class="drafts-panel__time" datetime={draft.updatedAt}>
                            {savedAt(draft.updatedAt)}
                        </time>
                    </button>
                    <button
                        type="button"
                        class="drafts-panel__delete"
                        aria-label="Delete draft: {start(excerpt)}"
                        aria-disabled={busy !== undefined}
                        onclick={() => void remove(draft, index)}
                    >
                        <Trash2 size={20} aria-hidden="true" />
                    </button>
                </li>
            {/each}
        </ul>
    {/if}
</section>

<style>
@layer components {
    .drafts-panel {
        display: flex;
        flex: 1;
        flex-direction: column;
        gap: var(--space-2);
        min-height: 12rem;
        padding: var(--space-2) var(--space-5) var(--space-4);
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    .drafts-panel__header {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-3);
    }

    .drafts-panel__title {
        margin: 0;
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
    }

    .drafts-panel__back {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        min-height: var(--size-target);
        /* Pulls the icon back to the text edge, so the hover fill hangs outside it. */
        margin-inline-start: calc(-1 * var(--space-3));
        padding-inline: var(--space-3) var(--space-4);
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        font-weight: 600;
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:active {
            scale: var(--scale-press);
        }
    }

    .drafts-panel__empty {
        margin: var(--space-4) 0;
        color: var(--muted);
    }

    .drafts-panel__list {
        display: grid;
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .drafts-panel__item {
        display: flex;
        align-items: center;
        gap: var(--space-2);

        & + & {
            border-block-start: 1px solid var(--border);
        }
    }

    .drafts-panel__pick {
        display: grid;
        flex: 1;
        gap: var(--space-1);
        min-width: 0;
        min-height: var(--size-target);
        margin-inline-start: calc(-1 * var(--space-3));
        padding: var(--space-3);
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        text-align: start;
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:focus-visible {
            outline-offset: -3px;
        }

        &:not([aria-disabled="true"]):active {
            scale: var(--scale-press);
        }

        &[aria-disabled="true"] {
            cursor: default;
        }

        &[aria-busy="true"] {
            background: var(--accent-soft);

            /* Forced colors drop the background, so the outline shows the state there. */
            @media (forced-colors: active) {
                outline: 2px solid Highlight;
                outline-offset: -2px;
            }
        }

        &[aria-disabled="true"]:not([aria-busy="true"]) {
            opacity: var(--opacity-disabled);
        }
    }

    .drafts-panel__kind,
    .drafts-panel__time {
        color: var(--muted);
        font-size: var(--text-sm);
    }

    .drafts-panel__kind {
        font-weight: 600;
    }

    .drafts-panel__excerpt {
        display: -webkit-box;
        overflow: hidden;
        overflow-wrap: anywhere;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
    }

    .drafts-panel__delete {
        display: inline-flex;
        flex: none;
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

        &:not([aria-disabled="true"]):active {
            scale: var(--scale-press);
        }

        &[aria-disabled="true"] {
            opacity: var(--opacity-disabled);
            cursor: default;
        }
    }

    @media (hover: hover) {
        .drafts-panel__back:hover,
        .drafts-panel__pick:not([aria-disabled="true"]):hover,
        .drafts-panel__delete:not([aria-disabled="true"]):hover {
            background: var(--soft);
        }

        .drafts-panel__delete:not([aria-disabled="true"]):hover {
            color: var(--danger);
        }
    }

    @media (width < 43.75em) {
        .drafts-panel {
            padding-inline: var(--space-4);
        }
    }
}
</style>
