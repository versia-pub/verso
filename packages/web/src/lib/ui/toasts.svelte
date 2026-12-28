<script lang="ts">
import CircleAlert from "@lucide/svelte/icons/circle-alert";
import X from "@lucide/svelte/icons/x";
import { flip } from "svelte/animate";
import { fade } from "svelte/transition";
import Button from "./button.svelte";
import { BASE, EXIT, motionMs } from "./motion.ts";
import type { ToastKind, Toasts } from "./toasts.ts";

type Props = {
    toasts: Toasts;
};

let { toasts }: Props = $props();

let root = $state<HTMLElement>();
const newest = $derived(toasts.items.at(-1)?.id);

// In the top layer they have one place in the window, whatever dialog they are in. Each new one
// brings the list above what has opened since.
$effect(() => {
    void newest;
    root?.hidePopover();
    root?.showPopover();
});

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

// A toast that is fading out is still in the DOM, and is not a place for focus to go.
const sibling = (item: Element, step: "nextElementSibling" | "previousElementSibling") => {
    let found = item[step];

    while (found?.hasAttribute("inert")) found = found[step];

    return found;
};

// Keeps focus on a toast if one is left, and in the page otherwise, so it never falls to the body.
const dismiss = (event: MouseEvent & { currentTarget: HTMLElement }, id: number): void => {
    const item = event.currentTarget.closest(".toasts__item");
    const focused = item?.contains(document.activeElement) ?? false;
    const neighbour = item && (sibling(item, "nextElementSibling") ??
        sibling(item, "previousElementSibling"));

    pointed.delete(id);
    toasts.dismiss(id);

    if (!focused) return;

    const target = neighbour?.querySelector("button") ?? document.getElementById("main");
    target?.focus({ preventScroll: true });
};
</script>

{#snippet list(kind: ToastKind)}
    {#each toasts.items.filter((toast) => toast.kind === kind) as toast (toast.id)}
        <div
    class="toasts__item"
    role="presentation"
    out:fade={{ duration: motionMs(EXIT) }}
    animate:flip={{ duration: motionMs(BASE) }}
    onoutrostart={(event) => event.currentTarget.setAttribute("inert", "")}
    onpointerenter={(event) => point(event, toast.id)}
    onpointerleave={(event) => unpoint(event, toast.id)}
    onpointercancel={(event) => unpoint(event, toast.id)}
    onfocusin={() => toasts.hold(toast.id)}
    onfocusout={() => toasts.release(toast.id)}
>
    {#if kind === "error"}
        <CircleAlert size={20} aria-hidden="true" class="toasts__icon" />
    {/if}
    <p class="toasts__message">{toast.message}</p>
    <Button
        variant="icon"
        aria-label="Dismiss"
        onclick={(event) => dismiss(event, toast.id)}
    >
        <X size={20} aria-hidden="true" />
    </Button>
</div>
    {/each}
{/snippet}

<!-- Live regions announce only what is added to them once they exist, and mustn't nest. -->
<div class="toasts" popover="manual" bind:this={root}>
    <div class="toasts__region" role="status" aria-atomic="false">{@render list("info")}</div>
    <div class="toasts__region" role="alert" aria-atomic="false">{@render list("error")}</div>
</div>

<style>
@layer components {
    .toasts {
        --toasts-from: var(--space-3);
        position: fixed;
        inset-inline: 0;
        inset-block: auto calc(env(safe-area-inset-bottom) + var(--space-3));
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        width: auto;
        margin: 0;
        padding: 0 var(--space-3);
        border: 0;
        background: none;
        overflow: visible;
        pointer-events: none;
    }

    .toasts__region {
        display: contents;
    }

    .toasts__item {
        --edge: var(--pop-border);

        display: flex;
        align-items: center;
        gap: var(--space-2);
        width: fit-content;
        max-width: min(100%, 28rem);
        padding-block: var(--space-1);
        padding-inline: var(--space-4) var(--space-1);
        border: var(--line) solid var(--edge);
        border-radius: var(--radius-lg);
        background: var(--surface);
        box-shadow: var(--edge-ring), var(--shadow-pop);
        color: var(--text);
        pointer-events: auto;
    }

    .toasts__item :global(.toasts__icon) {
        flex: none;
        color: var(--danger);
    }

    .toasts__message {
        margin: 0;
        padding-block: var(--space-2);
        overflow-wrap: anywhere;
    }

    @keyframes toasts-fade-in {
        from {
            opacity: 0;
        }
    }

    @keyframes toasts-rise {
        from {
            translate: 0 var(--toasts-from);
        }
    }

    @media (prefers-reduced-motion: no-preference) {
        .toasts__item {
            animation:
                toasts-fade-in var(--duration-base) var(--ease-out),
                toasts-rise var(--duration-spring) var(--ease-spring);
        }
    }

    @media (width < 43.75em) {
        /* Under the top bar, clear of the buttons at the end of a page. */
        .toasts {
            --toasts-from: calc(-1 * var(--space-3));
            inset-block: calc(var(--size-top-bar) + var(--space-2)) auto;
        }
    }
}
</style>
