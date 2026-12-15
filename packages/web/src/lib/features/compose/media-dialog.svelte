<script lang="ts">
import type { Snippet } from "svelte";
import Button from "../../ui/button.svelte";
import Modal from "../../ui/modal.svelte";

type Props = {
    /** The title, which names the dialog. */
    title: string;
    /** Whether the dialog is open. */
    open: boolean;
    /** A line under the title. */
    subtitle?: string;
    /** The id of the subtitle, for what it describes. */
    subtitleId?: string;
    /** How wide it is on a screen with room, as a CSS length. */
    width: string;
    /** Fills the soft pane beside the content, or above it on a phone. */
    media?: Snippet;
    /** How wide that pane is on a screen with room, as a CSS length. */
    mediaWidth?: string;
    /** How tall that pane is on a phone, as a CSS length. */
    band?: string;
    /** Called once it has closed, however it was closed. */
    onClose: () => void;
    /** Called once it is open and drawn, to put focus where it belongs. */
    onOpen?: () => void;
    children: Snippet;
};

let {
    title,
    subtitle,
    subtitleId,
    open,
    width,
    media,
    mediaWidth = "20rem",
    band = "28dvh",
    onClose,
    onOpen,
    children,
}: Props = $props();

const id = $props.id();

let dialog = $state<HTMLDialogElement>();
</script>

<Modal
    kind="sheet"
    bind:element={dialog}
    {open}
    {onOpen}
    style="--modal-width: {width}"
    aria-labelledby="{id}-title"
    onclose={onClose}
>
    <div
        class="media-dialog"
        class:media-dialog--split={media !== undefined}
        style:--media-dialog-media={mediaWidth}
        style:--media-dialog-band={band}
    >
        <header class="media-dialog__header">
            <h2 class="media-dialog__title" id="{id}-title">{title}</h2>
            <Button onclick={() => dialog?.close()}>Done</Button>
            {#if subtitle !== undefined}
                <p class="media-dialog__subtitle" id={subtitleId}>{subtitle}</p>
            {/if}
        </header>
        {#if media !== undefined}
            <div class="media-dialog__media">{@render media()}</div>
        {/if}
        <div class="media-dialog__body">
            {@render children()}
        </div>
    </div>
</Modal>

<style>
@layer components {
    .media-dialog {
        --media-dialog-inset: var(--space-5);
        --media-dialog-pane-min: 26rem;

        display: grid;
        grid-template: "header" auto "body" minmax(0, 1fr) / minmax(0, 1fr);
        /* It shrinks to the dialog's height, and the body scrolls. */
        min-block-size: 0;
    }

    .media-dialog__header {
        grid-area: header;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: var(--space-1) var(--space-3);
        align-items: baseline;
        padding: var(--space-3) var(--media-dialog-inset) var(--space-2);
    }

    .media-dialog__subtitle {
        grid-column: 1 / -1;
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .media-dialog__title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
        text-wrap: balance;
    }

    .media-dialog__body {
        grid-area: body;
        min-block-size: 0;
        display: grid;
        gap: var(--space-3);
        align-content: start;
        padding: var(--space-2) var(--media-dialog-inset) var(--space-5);
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    .media-dialog__media {
        grid-area: media;
        display: grid;
        place-items: center;
        /* The pane's size comes from the content beside it, so what it holds fits it. */
        container-type: size;
        block-size: var(--media-dialog-band);
        padding: var(--space-3);
        background: var(--soft);
    }

    @media (width >= 43.75em) {
        .media-dialog--split {
            grid-template:
                "media header" auto
                "media body" minmax(0, 1fr)
                / min(var(--media-dialog-media), 55%) minmax(0, 1fr);
        }

        .media-dialog__media {
            block-size: auto;
            padding: var(--space-4);
        }
    }

    /* Only a window tall enough for it, so a short one lets the body scroll instead. */
    @media (width >= 43.75em) and (height >= 36rem) {
        .media-dialog__media {
            min-block-size: var(--media-dialog-pane-min);
        }
    }

    @media (width < 43.75em) {
        .media-dialog {
            --media-dialog-inset: var(--space-4);
        }

        .media-dialog--split {
            grid-template:
                "header" auto
                "media" auto
                "body" minmax(0, 1fr)
                / minmax(0, 1fr);
        }

        .media-dialog__body {
            padding-block-end: calc(var(--space-5) + env(safe-area-inset-bottom));
        }
    }
}
</style>
