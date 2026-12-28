<script lang="ts">
import CircleAlert from "@lucide/svelte/icons/circle-alert";
import WifiOff from "@lucide/svelte/icons/wifi-off";
import X from "@lucide/svelte/icons/x";
import { tick, untrack } from "svelte";
import { flip } from "svelte/animate";
import { fade } from "svelte/transition";
import Button from "./button.svelte";
import { BASE, EXIT, motionMs } from "./motion.ts";
import type { ToastKind, Toasts } from "./toasts.ts";

type Props = {
    toasts: Toasts;
};

let { toasts }: Props = $props();

const uid = $props.id();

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
const sibling = (
    item: Element,
    step: "nextElementSibling" | "previousElementSibling",
    stays: ReadonlySet<string>,
): Element | null => {
    let found = item[step];

    while (found && !stays.has(found.getAttribute("data-toast") ?? "")) found = found[step];

    return found;
};

/** What had the focus before a toast took it. */
let from: HTMLElement | undefined;

const onfocusin = ({ relatedTarget }: FocusEvent): void => {
    if (!(relatedTarget instanceof HTMLElement) || root?.contains(relatedTarget)) return;

    from = relatedTarget;
};

// Keeps focus on a toast if one is left when the one it is in goes, for whatever reason. Otherwise
// it goes back to where it was, or to the dialog or page if that is gone, so it never falls to the
// body. It runs before the toast is removed.
$effect.pre(() => {
    const stays = new Set(toasts.items.map(({ id }) => String(id)));
    const item = untrack(() => root)?.contains(document.activeElement)
        ? document.activeElement?.closest(".toasts__item")
        : undefined;
    if (!item) return;

    if (stays.has(item.getAttribute("data-toast") ?? "")) {
        // Its button can go while the toast stays, so Dismiss takes the focus.
        const shown = toasts.items.find(({ id }) => String(id) === item.getAttribute("data-toast"));
        if (!shown?.action && document.activeElement?.matches(".toasts__action")) {
            item.querySelector<HTMLElement>(".toasts__buttons > :last-child")?.focus();
        }
        return;
    }

    const neighbour = sibling(item, "nextElementSibling", stays) ??
        sibling(item, "previousElementSibling", stays);

    // Afterwards, as one that takes its place may not be there yet.
    void tick().then(() => {
        const next = neighbour ?? root?.querySelector(".toasts__item:not([inert])");
        const target = next?.querySelector("button") ?? from;
        target?.focus({ preventScroll: true });
        if (target && document.activeElement === target) return;

        const page = root?.closest("dialog") ?? document.getElementById("main");
        page?.focus({ preventScroll: true });
    });
});

const dismiss = (id: number): void => {
    pointed.delete(id);
    toasts.dismiss(id);
};
</script>

{#snippet list(kind: ToastKind)}
    {#each toasts.items.filter((toast) => toast.kind === kind) as toast (toast.id)}
        <div
    class="toasts__item"
    class:toasts__item--action={toast.action}
    data-toast={toast.id}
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
    <div class="toasts__body">
        {#if toast.icon === "offline"}
            <WifiOff size={20} aria-hidden="true" class="toasts__icon" />
        {:else if kind === "error"}
            <CircleAlert size={20} aria-hidden="true" class="toasts__icon" />
        {/if}
        <p class="toasts__message" id="{uid}-{toast.id}">{toast.message}</p>
    </div>
    <!-- The region would read out "Retrying…" and "Retry" with no word of what they are about. -->
    <div class="toasts__buttons" aria-live="off">
        {#if toast.action}
            <!-- Not `disabled`, so it keeps focus while it is busy. -->
            <Button
                variant="soft"
                size="small"
                class="toasts__action"
                aria-disabled={toast.action.busy ? "true" : undefined}
                aria-describedby="{uid}-{toast.id}"
                onclick={() => toasts.press(toast.id)}
            >
                {toast.action.label}
            </Button>
        {/if}
        <Button variant="icon" aria-label="Dismiss" onclick={() => dismiss(toast.id)}>
            <X size={20} aria-hidden="true" />
        </Button>
    </div>
</div>
    {/each}
{/snippet}

<!-- Live regions announce only what is added to them once they exist, and mustn't nest. -->
<div class="toasts" popover="manual" bind:this={root} {onfocusin}>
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
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        column-gap: var(--space-2);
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

    .toasts__body {
        display: flex;
        flex: 1 1 0;
        /* The icon stands on the first line. */
        align-items: flex-start;
        gap: var(--space-2);
    }

    /* Narrower than this and the buttons go below. The window's width caps it for large text. */
    .toasts__item--action .toasts__body {
        min-inline-size: min(12em, 60vw);
        padding-inline-end: var(--space-2);
    }

    .toasts__body :global(.toasts__icon) {
        flex: none;
        margin-block-start: calc(var(--space-2) + (1lh - 20px) / 2);
        color: var(--danger);
    }

    .toasts__buttons {
        display: flex;
        align-items: center;
        gap: var(--space-2);
    }

    .toasts__buttons :global(.toasts__action) {
        /* With large text on a narrow phone "Retrying…" needs the room. */
        --button-padding: min(var(--space-3), 4vw);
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
