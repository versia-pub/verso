<script lang="ts">
import AltField from "./alt-field.svelte";
import AltTips from "./alt-tips.svelte";
import type { ComposerState } from "./composer-state.svelte.ts";
import CropPreviews from "./crop-previews.svelte";
import type { Draft } from "./drafts.ts";
import FocusPicker from "./focus-picker.svelte";
import MediaDialog from "./media-dialog.svelte";
import MediaPicture from "./media-picture.svelte";
import { capitalised, type MediaDialogKind, mediaNoun, showsPreview } from "./media-labels.ts";

type Props = {
    composer: ComposerState;
    /** The dialog that is open, if any. */
    kind: MediaDialogKind | null;
    /** The media it is about. The dialog is open while there is one. */
    item?: Draft["media"][number];
    /** Where `item` is among the draft's media, from 0. */
    index: number;
    /** Called once a dialog has closed. */
    onClose: () => void;
};

let { composer, kind, item, index, onClose }: Props = $props();

const id = $props.id();

let field = $state<ReturnType<typeof AltField>>();
let picker = $state<ReturnType<typeof FocusPicker>>();
// The last media stays on show while its dialog fades out, even if it was removed.
let shown = $state.raw<{ item: Draft["media"][number]; index: number }>();

$effect.pre(() => {
    if (item !== undefined) shown = { item, index };
});

const opens = (which: MediaDialogKind): boolean => item !== undefined && kind === which;
const name = $derived(
    shown === undefined ? "" : `${mediaNoun(shown.item.type)} ${shown.index + 1}`,
);
</script>

<MediaDialog
    title="Describe {name}"
    open={opens("description")}
    width="46rem"
    mediaWidth="20rem"
    band="28dvh"
    {onClose}
    onOpen={() => field?.focus()}
>
    {#snippet media()}
        {#if shown !== undefined}
            <MediaPicture type={shown.item.type} previewUrl={shown.item.previewUrl} />
        {/if}
    {/snippet}
    {#if shown !== undefined}
        {@const media = shown.item}
        <AltField
            bind:this={field}
            id="{id}-description"
            label="Description of {name}"
            value={media.description}
            limit={composer.limits.descriptionCharacters}
            onChange={(description) => composer.describeMedia(media.id, description)}
        />
        <AltTips />
    {/if}
</MediaDialog>

<MediaDialog
    title="Focus point of {name}"
    subtitle="Choose what stays in view when it's cropped."
    subtitleId="{id}-subtitle"
    open={opens("focus")}
    width="50rem"
    mediaWidth="24rem"
    band="42dvh"
    {onClose}
    onOpen={() => picker?.focusMarker()}
>
    {#snippet media()}
        {#if shown !== undefined && shown.item.previewUrl !== null}
            {@const picked = shown.item}
            <FocusPicker
                bind:this={picker}
                src={shown.item.previewUrl}
                focus={picked.focus}
                hintId="{id}-subtitle"
                onChange={(focus) => composer.focusMedia(picked.id, focus)}
            />
        {/if}
    {/snippet}
    {#if shown !== undefined && shown.item.previewUrl !== null}
        {@const media = shown.item}
        <CropPreviews
            src={shown.item.previewUrl}
            focus={media.focus}
            onCenter={() => composer.focusMedia(media.id, { x: 0, y: 0 })}
        />
    {/if}
</MediaDialog>

<MediaDialog title={capitalised(name)} open={opens("preview")} width="36rem" {onClose}>
    {#if shown !== undefined}
        <img class="media-dialogs__picture" src={shown.item.previewUrl} alt={shown.item.description} />
    {/if}
</MediaDialog>

<style>
@layer components {
    .media-dialogs__picture {
        display: block;
        inline-size: 100%;
        max-block-size: 70vh;
        border-radius: var(--radius-md);
        outline: 1px solid var(--image-outline);
        outline-offset: -1px;
        object-fit: contain;
    }
}
</style>
