<script lang="ts">
import Button from "../../ui/button.svelte";
import Modal from "../../ui/modal.svelte";
import { mediaNoun } from "../../ui/status/labels.ts";
import AltField from "./alt-field.svelte";
import AltHelp from "./alt-help.svelte";
import type { ComposerState } from "./composer-state.svelte.ts";
import CropPreviews from "./crop-previews.svelte";
import type { Draft } from "./drafts.ts";
import FocusPicker from "./focus-picker.svelte";
import { mediaHelp } from "./media-help.ts";
import { showsPreview } from "./media-labels.ts";

type Props = {
    composer: ComposerState;
    /** The media being edited. The dialog is open while there is one. */
    item?: Draft["media"][number];
    /** Where `item` is among the draft's media, from 0. */
    index: number;
    /** Called once the dialog has closed. */
    onClose: () => void;
};

let { composer, item, index, onClose }: Props = $props();

const id = $props.id();

let dialog = $state<HTMLDialogElement>();
let field = $state<ReturnType<typeof AltField>>();
let picker = $state<ReturnType<typeof FocusPicker>>();
// The picture's natural size, which gives the dialog its shape.
let width = $state(0);
let height = $state(0);
// The last media stays on show while the dialog fades out, even if it was removed.
let shown = $state.raw<{ item: Draft["media"][number]; index: number }>();

$effect.pre(() => {
    if (item !== undefined) shown = { item, index };
});

const ratio = $derived(width > 0 && height > 0 ? width / height : 1);
const src = $derived(
    shown !== undefined && showsPreview(shown.item.type, shown.item.previewUrl)
        ? shown.item.previewUrl
        : null,
);
const centred = $derived((shown?.item.focus?.x ?? 0) === 0 && (shown?.item.focus?.y ?? 0) === 0);

const reset = (mediaId: string): void => {
    composer.focusMedia(mediaId, { x: 0, y: 0 });
    // Reset goes away, so focus moves to what it reset.
    picker?.focusMarker();
};
</script>

<Modal
    kind="sheet"
    bind:element={dialog}
    open={item !== undefined}
    onOpen={() => field?.focus()}
    class={["media-editor-modal", { "media-editor-modal--split": src !== null }]}
    style="--ratio: {ratio}"
    aria-labelledby="{id}-title"
    onclose={onClose}
>
    {#if shown !== undefined}
        {@const media = shown.item}
        {@const help = mediaHelp(media.type)}
        {#key media.id}
            <div class="media-editor" class:media-editor--split={src !== null}>
                <header class="media-editor__header">
                    <h2 class="media-editor__title" id="{id}-title">
                        Edit {mediaNoun(media.type)} {shown.index + 1}
                    </h2>
                    <Button variant="soft" onclick={() => dialog?.close()}>Done</Button>
                </header>
                {#if src !== null}
                    <div class="media-editor__picture">
                        <FocusPicker
                            bind:this={picker}
                            {src}
                            focus={media.focus}
                            hint={centred}
                            bind:width
                            bind:height
                            onChange={(focus) => composer.focusMedia(media.id, focus)}
                        />
                    </div>
                {/if}
                <div class="media-editor__body">
                    <AltField
                        bind:this={field}
                        value={media.description}
                        placeholder={help.placeholder}
                        describedBy="{id}-hint"
                        limit={composer.limits.descriptionCharacters}
                        onChange={(description) => composer.describeMedia(media.id, description)}
                    />
                    <AltHelp
                        hintId="{id}-hint"
                        tips={help.tips}
                        value={media.description}
                        limit={composer.limits.descriptionCharacters}
                    />
                    {#if src !== null}
                        <div class="media-editor__crops">
                            <CropPreviews
                                {src}
                                focus={media.focus}
                                onReset={centred ? undefined : () => reset(media.id)}
                            />
                        </div>
                    {/if}
                </div>
            </div>
        {/key}
    {/if}
</Modal>

<style>
@layer components {
    :global(.media-editor-modal) {
        --modal-width: 34rem;
    }

    .media-editor {
        --media-editor-inset: 1.25rem;

        display: grid;
        grid-template: "header" auto "body" minmax(0, 1fr) / minmax(0, 1fr);
        /* It shrinks to the dialog's height, and the body scrolls. */
        min-block-size: 0;
    }

    /* Without a picture the column has no height to take, so the field starts taller. */
    .media-editor:not(.media-editor--split) {
        --alt-field-rows: 8;
        --alt-field-max-rows: 12;
    }

    .media-editor__header {
        grid-area: header;
        display: flex;
        /* With large text, Done moves to its own line rather than break a word. */
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: var(--space-3);
        padding: var(--space-4) var(--media-editor-inset) var(--space-2);
    }

    .media-editor__title {
        min-inline-size: 0;
        margin: 0;
        margin-inline-end: auto;
        overflow-wrap: anywhere;
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
    }

    .media-editor__picture {
        grid-area: media;
        display: grid;
        grid-template: minmax(0, 1fr) / minmax(0, 1fr);
        min-inline-size: 0;
        background: var(--soft);
    }

    .media-editor__body {
        grid-area: body;
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        min-block-size: 0;
        /* Room at the top for the focus ring of what scrolls to it. */
        padding: var(--space-1) var(--media-editor-inset) var(--media-editor-inset);
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    /* Further from the field's help than the help is from the field. */
    .media-editor__crops {
        margin-block-start: var(--space-4);
    }

    @media (width < 43.75em) {
        .media-editor {
            --media-editor-inset: var(--space-4);
        }

        .media-editor--split {
            grid-template:
                "header" auto
                "media" auto
                "body" minmax(0, 1fr)
                / minmax(0, 1fr);
        }

        .media-editor__picture {
            inline-size: 100%;
            aspect-ratio: var(--ratio);
            max-block-size: 42dvh;
        }

        .media-editor--split .media-editor__body {
            padding-block-start: var(--space-4);
        }

        .media-editor__body {
            padding-block-end: calc(var(--media-editor-inset) + env(safe-area-inset-bottom));
        }
    }

    /* The pane takes the picture's shape, within what the window leaves beside the column. */
    @media (width >= 43.75em) {
        :global(.media-editor-modal--split) {
            --media-editor-column: min(26rem, 55vw);
            --media-editor-pane-max: min(
                46rem,
                100vw - var(--media-editor-column) - 2 * var(--space-4) - 2px
            );
            --media-editor-pane-height: min(
                clamp(28rem, var(--media-editor-pane-max) / var(--ratio), 36rem),
                100dvh - 2 * var(--space-5) - 2px
            );
            --modal-width: calc(
                clamp(
                        14rem,
                        var(--media-editor-pane-height) * var(--ratio),
                        var(--media-editor-pane-max)
                    ) + var(--media-editor-column) + 2px
            );
        }

        .media-editor--split {
            grid-template:
                "media header" auto
                "media body" minmax(0, 1fr)
                / minmax(0, 1fr) var(--media-editor-column);
            min-block-size: var(--media-editor-pane-height);
        }
    }
}
</style>
