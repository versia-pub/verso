<script lang="ts">
import { tick } from "svelte";
import { flip } from "svelte/animate";
import Checkbox from "../../ui/checkbox.svelte";
import { conceal, motionMs } from "../../ui/motion.ts";
import type { ComposerState } from "./composer-state.svelte.ts";
import { TileDrag } from "./media-drag.svelte.ts";
import MediaDialogs from "./media-dialogs.svelte";
import { capitalised, type MediaDialogKind, mediaNoun, pendingStatus } from "./media-labels.ts";
import MediaTile from "./media-tile.svelte";

type Props = {
    composer: ComposerState;
    /** Called when the last media is removed with focus on it, so focus has somewhere to go. */
    onEmpty?: () => void;
};

let { composer, onEmpty }: Props = $props();

const items = $derived(composer.draft.media);
const status = $derived(pendingStatus(composer.pending));

let root = $state<HTMLElement>();
/** The dialog that is open, and the id of the media it is about. */
let editing = $state<{ id: string; kind: MediaDialogKind } | null>(null);
/** Tells screen readers where a media moved to. */
let moved = $state("");

const editingIndex = $derived(items.findIndex((item) => item.id === editing?.id));

// The post is being sent, so a dialog's edits would be too late.
$effect(() => {
    if (!composer.posting) return;

    editing = null;
    for (const menu of root?.querySelectorAll<HTMLElement>("[popover]:popover-open") ?? []) {
        menu.hidePopover();
    }
});

// Cleared first, since a screen reader skips text that is set to what it already says.
const announce = async (text: string): Promise<void> => {
    moved = "";
    await tick();
    moved = text;
};

const announcePlace = (mediaId: string): void => {
    const index = items.findIndex((item) => item.id === mediaId);
    const item = items[index];
    if (item !== undefined) {
        void announce(`${capitalised(mediaNoun(item.type))} ${index + 1} of ${items.length}`);
    }
};

const drag = new TileDrag({
    ids: () => items.map((item) => item.id),
    blocked: () => composer.posting,
    move: (id, to) => composer.moveMedia(id, to),
    onDrop: announcePlace,
});

// The tile in the pointer's hand doesn't slide, since it is already where the pointer is.
const flipTile = (
    node: Element,
    rects: { from: DOMRect; to: DOMRect },
    params: { duration: number },
): ReturnType<typeof flip> =>
    node instanceof HTMLElement && node.dataset.mediaId === drag.id
        ? { duration: 0 }
        : flip(node, rects, params);

const editButton = (mediaId: string): HTMLElement | null | undefined =>
    root?.querySelector<HTMLElement>(
        `[data-media-id="${CSS.escape(mediaId)}"] .media-tile__button`,
    );

/** Opens the description dialog of the first media without a description. */
export const describeFirst = (): void => {
    const first = items.find(({ description }) => description.trim() === "");
    if (first !== undefined) editing = { id: first.id, kind: "description" };
};

const closed = async (): Promise<void> => {
    const mediaId = editing?.id;
    editing = null;
    await tick();

    if (mediaId !== undefined) editButton(mediaId)?.focus();
};

/** Moves the media at `index` by one place and keeps focus on it. */
const move = async (index: number, by: -1 | 1): Promise<void> => {
    const item = items[index];
    const to = index + by;
    if (item === undefined || to < 0 || to >= items.length || composer.posting) return;

    composer.moveMedia(item.id, to);
    announcePlace(item.id);
    await tick();
    editButton(item.id)?.focus();
};

const choose = (index: number, mediaId: string, action: MediaDialogKind | "remove"): void => {
    if (composer.posting) return;

    if (action === "remove") void remove(index, mediaId);
    else editing = { id: mediaId, kind: action };
};

const remove = async (index: number, mediaId: string): Promise<void> => {
    if (composer.posting) return;

    if (editing?.id === mediaId) editing = null;
    composer.removeMedia(mediaId);
    await tick();

    // The tile that takes the removed one's place, or the one before it if that was the last.
    const nextId = items[Math.min(index, items.length - 1)]?.id;
    if (nextId === undefined) onEmpty?.();
    else editButton(nextId)?.focus();
};
</script>

<div bind:this={root} class="media-list">
    {#if items.length > 0 || composer.pending.length > 0}
        <ul
            class="media-list__grid"
            class:media-list__grid--dragging={drag.id !== null}
            {@attach drag.attach}
        >
            {#each items as item, index (item.id)}
                <li
                    class="media-list__item"
                    class:media-list__item--dragging={drag.id === item.id}
                    class:media-list__item--settling={drag.settling === item.id}
                    style:translate={drag.id === item.id ? `${drag.x}px ${drag.y}px` : undefined}
                    data-media-id={item.id}
                    animate:flipTile={{ duration: motionMs(350) }}
                    out:conceal
                    onoutrostart={(event) => event.currentTarget.setAttribute("inert", "")}
                >
                    <MediaTile
                        {item}
                        {index}
                        onChoose={(action) => choose(index, item.id, action)}
                        onMove={(by) => void move(index, by)}
                    />
                </li>
            {/each}
            {#each composer.pending as upload (upload.key)}
                <li class="media-list__item media-list__item--pending"><MediaTile {upload} /></li>
            {/each}
        </ul>
    {/if}
    <div class="visually-hidden" role="status">
        {#each status as line}<p>{line}</p>{/each}
    </div>
    <div class="visually-hidden" role="status">{moved}</div>
    {#if items.length > 0 && composer.draft.spoiler === ""}
        <Checkbox
            checked={composer.draft.sensitive}
            onChange={(sensitive) => composer.change({ sensitive })}
        >
            Hide media behind a warning
        </Checkbox>
    {/if}
    <MediaDialogs
        {composer}
        kind={editing?.kind ?? null}
        item={items[editingIndex]}
        index={editingIndex}
        onClose={() => void closed()}
    />
</div>

<style>
@layer components {
    /* The grid and checkbox are items of the body, so the body's gap spaces them. */
    .media-list {
        display: contents;
    }

    .media-list__grid {
        position: relative;
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
        gap: var(--space-3);
        margin: 0;
        padding: 0;
        list-style: none;

        &.media-list__grid--dragging {
            cursor: grabbing;
        }
    }

    .media-list__item {
        position: relative;
        border-radius: var(--radius-lg);
        transition:
            translate var(--duration-spring) var(--ease-spring),
            scale var(--duration-press) var(--ease-out),
            box-shadow var(--duration-press) var(--ease-out);

        &.media-list__item--settling {
            z-index: 1;
        }

        /* A new upload springs in. Its tile replaces it without a second entrance. */
        &.media-list__item--pending {
            transition:
                scale var(--duration-spring) var(--ease-spring),
                opacity var(--duration-base) var(--ease-out);

            @starting-style {
                scale: 0.9;
                opacity: 0;
            }
        }

        /* The tile follows the pointer, so only its lift is eased. */
        &.media-list__item--dragging {
            z-index: 2;
            box-shadow: var(--shadow-pop);
            user-select: none;
            transition:
                scale var(--duration-press) var(--ease-out),
                box-shadow var(--duration-press) var(--ease-out);

            @media (prefers-reduced-motion: no-preference) {
                scale: 1.04;
            }
        }
    }
}
</style>
