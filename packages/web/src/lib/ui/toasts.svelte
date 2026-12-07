<script lang="ts">
import X from "@lucide/svelte/icons/x";
import type { ToastsState } from "./toasts.svelte.ts";

type Props = {
    toasts: ToastsState;
};

let { toasts }: Props = $props();

// The ones a mouse is over, so a leave after a cancel doesn't release twice.
const pointed = new Set<number>();

const point = (event: PointerEvent, id: number): void => {
    if (event.pointerType !== "mouse" || pointed.has(id)) return;

    pointed.add(id);
    toasts.hold(id);
};

const unpoint = (event: PointerEvent, id: number): void => {
    if (event.pointerType !== "mouse" || !pointed.delete(id)) return;

    toasts.release(id);
};

// Keeps focus on a toast if one is left, and in the page otherwise, so it never falls to the body.
const dismiss = (event: MouseEvent & { currentTarget: HTMLElement }, id: number): void => {
    const item = event.currentTarget.closest(".toasts__item");
    const focused = item?.contains(document.activeElement) ?? false;
    const neighbour = item?.nextElementSibling ?? item?.previousElementSibling;

    pointed.delete(id);
    toasts.dismiss(id);

    if (!focused) return;

    const target = neighbour?.querySelector("button") ?? document.getElementById("main");
    target?.focus({ preventScroll: true });
};
</script>

<div class="toasts" role="status" aria-atomic="false">
    {#each toasts.items as toast (toast.id)}
        <div
            class="toasts__item"
            role="presentation"
            onpointerenter={(event) => point(event, toast.id)}
            onpointerleave={(event) => unpoint(event, toast.id)}
            onpointercancel={(event) => unpoint(event, toast.id)}
            onfocusin={() => toasts.hold(toast.id)}
            onfocusout={() => toasts.release(toast.id)}
        >
            <p class="toasts__message">{toast.message}</p>
            <button
                type="button"
                class="toasts__dismiss"
                aria-label="Dismiss"
                onclick={(event) => dismiss(event, toast.id)}
            >
                <X size={18} aria-hidden="true" />
            </button>
        </div>
    {/each}
</div>

<style>
@layer components {
    .toasts {
        position: fixed;
        inset-inline: 0;
        bottom: var(--app-shell-bottom, var(--space-3));
        z-index: 5;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        padding-inline: var(--space-3);
        pointer-events: none;
    }

    .toasts__item {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        width: fit-content;
        max-width: min(100%, 28rem);
        padding-block: var(--space-1);
        padding-inline: var(--space-4) var(--space-1);
        border-radius: var(--radius-lg);
        background: var(--text);
        box-shadow: var(--shadow-pop);
        color: var(--bg);
        pointer-events: auto;
    }

    .toasts__message {
        margin: 0;
        padding-block: var(--space-2);
        overflow-wrap: anywhere;
    }

    .toasts__dismiss {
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
        color: inherit;
        cursor: pointer;

        &:focus-visible {
            outline-color: currentcolor;
        }

        @media (hover: hover) {
            &:hover {
                background: color-mix(in srgb, currentcolor 16%, transparent);
            }
        }
    }

    @keyframes toasts-in {
        from {
            opacity: 0;
            transform: translateY(var(--space-2));
        }
    }

    @media (prefers-reduced-motion: no-preference) {
        .toasts__item {
            animation: toasts-in var(--duration-base) var(--ease-out);
        }
    }

    @media (max-width: 699.98px) {
        .toasts {
            bottom: calc(var(--app-shell-bottom, var(--space-3)) + var(--fab-size, 0px) + 2 *
                var(--space-4));
        }
    }
}
</style>
