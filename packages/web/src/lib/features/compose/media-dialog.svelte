<script lang="ts">
import { type Snippet, tick } from "svelte";
import Button from "../../ui/button.svelte";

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
let pressedBackdrop = false;

$effect(() => {
    if (dialog === undefined) return;

    if (open && !dialog.open) {
        dialog.showModal();
        void tick().then(() => onOpen?.());
    } else if (!open && dialog.open) {
        dialog.close();
    }
});
</script>

<dialog
    bind:this={dialog}
    class="media-dialog"
    class:media-dialog--split={media !== undefined}
    style:--media-dialog-width={width}
    style:--media-dialog-media={mediaWidth}
    style:--media-dialog-band={band}
    aria-labelledby="{id}-title"
    onpointerdown={(event) => (pressedBackdrop = event.target === dialog)}
    onclick={(event) => {
        // A click on the backdrop targets the dialog; a drag out from inside doesn't count.
        if (pressedBackdrop && event.target === dialog) dialog?.close();
    }}
    onclose={onClose}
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
</dialog>

<style>
@layer components {
    .media-dialog {
        --media-dialog-inset: var(--space-5);
        --media-dialog-pane-min: 26rem;

        inline-size: min(var(--media-dialog-width), calc(100% - 2 * var(--space-4)));
        max-inline-size: none;
        max-block-size: calc(100dvh - 2 * var(--space-5));
        margin: auto;
        padding: 0;
        border: 1px solid var(--border);
        border-radius: var(--radius-xl);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--shadow-pop);
        overflow: hidden;
        opacity: 0;
        transition:
            opacity var(--duration-exit) var(--ease-out),
            display var(--duration-exit) allow-discrete,
            overlay var(--duration-exit) allow-discrete;

        &::backdrop {
            background: color-mix(in srgb, var(--scrim) 60%, transparent);
            opacity: 0;
            transition:
                opacity var(--duration-exit) var(--ease-out),
                display var(--duration-exit) allow-discrete,
                overlay var(--duration-exit) allow-discrete;
        }

        &[open] {
            display: grid;
            grid-template: "header" auto "body" minmax(0, 1fr) / minmax(0, 1fr);
            opacity: 1;
            transition:
                opacity var(--duration-spring) var(--ease-out),
                scale var(--duration-spring) var(--ease-spring),
                translate var(--duration-spring) var(--ease-spring);

            &::backdrop {
                opacity: 1;
                transition-duration: var(--duration-base);
            }
        }

        @starting-style {
            &[open] {
                opacity: 0;
                scale: 0.98;
            }

            &[open]::backdrop {
                opacity: 0;
            }
        }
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
        .media-dialog--split[open] {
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

    /* A sheet from the bottom edge, which the thumb reaches. */
    @media (width < 43.75em) {
        .media-dialog {
            --media-dialog-inset: var(--space-4);

            inline-size: 100%;
            max-block-size: calc(100dvh - var(--space-6));
            margin: auto 0 0;
            border-inline: 0;
            border-block-end: 0;
            border-radius: var(--radius-xl) var(--radius-xl) 0 0;

            &[open] {
                translate: 0;
            }

            @starting-style {
                &[open] {
                    translate: 0 2rem;
                    scale: 1;
                }
            }
        }

        .media-dialog--split[open] {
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
