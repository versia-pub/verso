<script lang="ts">
import { type Snippet, tick } from "svelte";
import type { HTMLDialogAttributes } from "svelte/elements";
import Announcer from "./announcer.svelte";
import { useApp } from "./app-context.ts";
import { isPhone } from "./phone.ts";
import { sheetDrag } from "./sheet-drag.ts";
import SheetHandle from "./sheet-handle.svelte";
import ToastList from "./toasts.svelte";

type Props = Omit<HTMLDialogAttributes, "open" | "onclick" | "onpointerdown"> & {
    /** Whether it is open. The dialog may close itself while this stays true, and it stays closed. */
    open: boolean;
    /**
     * `page` sits near the top and fills a phone. `sheet` is centred, and on a phone rises from
     * the bottom edge and can be dragged down to close.
     */
    kind: "page" | "sheet";
    /** The dialog element. */
    element?: HTMLDialogElement;
    /** Called once it is open and drawn, to put focus where it belongs. */
    onOpen?: () => void;
    /** Whether what was typed keeps it open after a stray press on the backdrop or a drag. */
    held?: () => boolean;
    /** Added to its own; to override a property set here, style it as `.parent :global(.class)`. */
    class?: HTMLDialogAttributes["class"];
    children: Snippet;
};

let {
    open,
    kind,
    element = $bindable(),
    onOpen,
    held,
    class: className,
    children,
    onclose,
    ...rest
}: Props = $props();

const { toasts } = useApp();

let pressedBackdrop = false;
// The element's own state, since it can close itself while `open` stays true.
let shown = $state(false);

$effect(() => {
    if (element === undefined) return;

    if (open && !element.open) {
        element.showModal();
        shown = true;
        void tick().then(() => {
            if (element?.open) onOpen?.();
        });
    } else if (!open && element.open) {
        element.close();
    }
});
</script>

<dialog
    {...rest}
    bind:this={element}
    class={["modal", `modal--${kind}`, className]}
    tabindex="-1"
    onclose={(event) => {
        shown = false;
        onclose?.(event);
    }}
    onpointerdown={(event) => (pressedBackdrop = event.target === element)}
    onclick={(event) => {
        // A click on the backdrop targets the dialog; a drag out from inside doesn't count,
        // nor does a press in a nested dialog.
        if (!pressedBackdrop || event.target !== element) return;

        if (!held?.()) element.close();
    }}
    {@attach kind === "sheet" && sheetDrag({
        sheet: () => element,
        isSheet: isPhone,
        close: () => element?.close(),
        held: () => held?.() ?? false,
    })}
>
    {#if kind === "sheet"}
        <SheetHandle />
    {/if}
    {@render children()}
    <!-- A modal dialog makes the app shell inert, so its toasts and live region are out of reach. -->
    {#if shown}
        <ToastList {toasts} />
        <Announcer dialog={element} />
    {/if}
</dialog>

<style>
@layer components {
    .modal {
        /* How far below its place it starts when it opens and ends when it closes. */
        --modal-rise: var(--space-3);
        --modal-fall: var(--space-2);
        --edge: var(--pop-border);

        /* It only takes the focus when the toast that had it goes. */
        outline: none;
        flex-direction: column;
        width: min(var(--modal-width), calc(100% - 2 * var(--space-4)));
        max-width: none;
        padding: 0;
        border: var(--line) solid var(--edge);
        border-radius: var(--radius-lg);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--edge-ring), var(--shadow-pop);
        overflow: hidden;

        /*
         * It stays in the page and the top layer while it fades out. A browser without
         * `overlay` would show it as a box with no backdrop, so it closes at once there.
         */
        @supports (overlay: auto) {
            opacity: 0;
            translate: 0 var(--modal-fall);
            pointer-events: none;
            transition:
                opacity var(--duration-exit) var(--ease-out),
                translate var(--duration-exit) var(--ease-out),
                display var(--duration-exit) allow-discrete,
                overlay var(--duration-exit) allow-discrete;
        }

        &[open] {
            display: flex;
            opacity: 1;
            translate: 0 0;
            pointer-events: auto;
            transition:
                opacity var(--duration-base) var(--ease-out),
                translate var(--duration-spring) var(--ease-spring);
        }

        /* Only its opacity fades, as a moving blur is slow. */
        &::backdrop {
            opacity: 0;
            background: var(--scrim);
            backdrop-filter: blur(var(--blur));
            transition: opacity var(--duration-exit) var(--ease-out);
        }

        /* A sheet's drag sets both: the dim follows the finger, with no transition to lag behind. */
        &[open]::backdrop {
            opacity: var(--sheet-shade, 1);
            transition: opacity var(--sheet-fade, var(--duration-base)) var(--ease-out);
        }

        @starting-style {
            &[open] {
                opacity: 0;
                translate: 0 var(--modal-rise);
            }

            &[open]::backdrop {
                opacity: 0;
            }
        }
    }

    /* A dialog inside another only dims it. */
    .modal :global(.modal)::backdrop {
        backdrop-filter: none;
    }

    /* Only the topmost dialog's toasts show, and the page's again as it closes. */
    .modal:is(:not([open]), :has(:global(.modal[open]))) > :global(.toasts) {
        display: none;
    }

    .modal--page {
        /* The gap above and below it, which the consumer sets. */
        margin: var(--modal-gap) auto auto;
        max-height: calc(100dvh - 2 * var(--modal-gap));
    }

    .modal--sheet {
        margin: auto;
        max-height: calc(100dvh - 2 * var(--space-5));
    }

    /* The title bar starts right under the grip's bar, over the rest of its height. */
    .modal--sheet > :global(.sheet-handle) {
        margin-block-end: calc(var(--space-3) - var(--sheet-handle-size));
    }

    /* No backdrop covers the scrollbar's gutter, which only the root's colour paints. */
    :global(html):has(.modal) {
        transition: background-color var(--duration-exit) var(--ease-out);
    }

    :global(html):has(.modal[open]) {
        --gutter-dim: color-mix(in srgb, var(--scrim-color) var(--scrim-alpha), var(--bg));

        background-color: var(--gutter-dim);
        transition-duration: var(--duration-base);
    }

    /* A second dialog's backdrop over the first's. */
    :global(html):has(.modal[open] :global(.modal[open])) {
        background-color: color-mix(
            in srgb,
            var(--scrim-color) var(--scrim-alpha),
            var(--gutter-dim)
        );
    }

    @media (width < 43.75em) {
        .modal {
            --modal-fall: 25%;

            width: 100%;

            /* It slides up from the bottom edge, with no overshoot that would show a gap. */
            &[open] {
                transition:
                    opacity var(--duration-base) var(--ease-out),
                    translate var(--duration-spring) var(--ease-out);
            }

            @starting-style {
                &[open] {
                    opacity: 1;
                    translate: 0 100%;
                }
            }
        }

        /* It covers the page, so the root's stable gutter would leave a strip beside it. */
        :global(html):has(.modal--page[open]) {
            scrollbar-gutter: auto;
        }

        .modal--page {
            height: 100dvh;
            max-height: none;
            margin: 0;
            padding-block-start: env(safe-area-inset-top);
            border: 0;
            border-radius: 0;
            box-shadow: none;
        }

        .modal--sheet {
            max-height: calc(100dvh - var(--space-6) - env(safe-area-inset-top));
            margin: auto 0 0;
            border-inline: 0;
            border-block-end: 0;
            border-radius: var(--radius-lg) var(--radius-lg) 0 0;
        }
    }
    }
    </style>
