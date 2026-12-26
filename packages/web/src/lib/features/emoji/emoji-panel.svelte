<!-- The popover the emoji picker shows in, a bottom sheet on a phone. -->
<script lang="ts">
import type { Snippet } from "svelte";
import { isPhone } from "../../ui/phone.ts";
import { sheetDrag } from "../../ui/sheet-drag.ts";
import SheetHandle from "../../ui/sheet-handle.svelte";

type Props = {
    /** The `popovertarget` of the button that opens it. */
    id: string;
    /** The `anchor-name` of the visible button that opens it. */
    anchor: string;
    /** The dialog's accessible name. */
    label?: string;
    /** Whether it is open. */
    open?: boolean;
    /** Keys pressed in it or on it. */
    onkeydown?: (event: KeyboardEvent) => void;
    children: Snippet;
};

let {
    id,
    anchor,
    label = "Emoji",
    open = $bindable(false),
    onkeydown,
    children,
}: Props = $props();

let panel = $state<HTMLElement>();

/** Opens it, for a control that isn't its `popovertarget`. */
export const show = (): void => panel?.showPopover();

/** Closes it. */
export const hide = (): void => panel?.hidePopover();

/** Focuses the panel itself. */
export const focus = (): void => panel?.focus();
</script>

<!-- Its controls take the keys, and it only hears them. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
    bind:this={panel}
    {onkeydown}
    {id}
    class="popover-surface emoji-panel"
    popover="auto"
    role="dialog"
    aria-label={label}
    tabindex="-1"
    style:position-anchor={anchor}
    ontoggle={(event) => (open = event.newState === "open")}
    {@attach sheetDrag({
        sheet: () => panel,
        isSheet: isPhone,
        close: hide,
    })}
>
    <SheetHandle />

    {@render children()}
</div>

<style>
@layer components {
    .emoji-panel {
        --emoji-panel-width: min(22rem, calc(100vw - 2 * var(--space-4)));
        /* Where text and emoji start, and where filled boxes do. */
        --emoji-inset: var(--space-3);
        --emoji-box-inset: var(--space-2);

        /* Above the button, up to 22.5rem tall; below it only where less than 14rem fits above. */
        position-area: top span-right;
        /* Outside `:popover-open`, as it stays a flex box while it leaves. */
        flex-direction: column;
        width: var(--emoji-panel-width);
        height: min(22.5rem, 60dvh, calc(100% - 2 * var(--space-2)));
        min-height: 14rem;
        margin: var(--space-2) 0;
        padding: 0;
        overflow: hidden;
        border-radius: var(--radius-lg);
        position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;

        &:popover-open {
            display: flex;
        }

        /* The panel is focused as a whole where the field isn't, and isn't a control. */
        &:focus {
            outline: none;
        }
    }

    /* Without anchor positioning: at the bottom of the page, centred. */
    @supports not (anchor-name: --x) {
        .emoji-panel {
            inset: auto 0 var(--space-4);
            margin: 0 auto;
        }
    }

    /* On a phone it is a sheet over the bottom half, with the page behind still in view. */
    @media (width < 43.75em) {
        .emoji-panel {
            --emoji-inset: var(--space-4);
            --emoji-box-inset: var(--space-4);

            inset: auto 0 0;
            position-area: none;
            width: auto;
            /* Half the page, or enough for a few rows of emoji in a short window. */
            height: max(50dvh, min(17rem, 100dvh - var(--space-6)));
            min-height: 0;
            margin: 0;
            padding-block-end: env(safe-area-inset-bottom);
            border-width: var(--line) 0 0;
            border-radius: var(--radius-lg) var(--radius-lg) 0 0;
            position-try-fallbacks: none;

            /* It slides by its whole height at full opacity, with no overshoot that would show a gap. */
            &:popover-open {
                transition: translate var(--duration-spring) var(--ease-out);
            }

            &:not(:popover-open) {
                opacity: 1;
                translate: 0 100%;
            }

            @supports (overlay: auto) {
                &:not(:popover-open) {
                    transition:
                        translate var(--duration-base) var(--ease-out),
                        display var(--duration-base) allow-discrete,
                        overlay var(--duration-base) allow-discrete;
                }
            }

            @starting-style {
                &:popover-open {
                    opacity: 1;
                    translate: 0 100%;
                }
            }
        }
    }
}
</style>
