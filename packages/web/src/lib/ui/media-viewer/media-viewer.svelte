<script lang="ts">
import { tick } from "svelte";
import { prefersReducedMotion } from "svelte/motion";
import type { MediaAttachment } from "../../api/mod.ts";
import MediaViewerBar from "./media-viewer-bar.svelte";
import MediaViewerCaption from "./media-viewer-caption.svelte";
import MediaViewerSlide from "./media-viewer-slide.svelte";
import MediaViewerSteps from "./media-viewer-steps.svelte";
import { fileOf, loadedRatio, slideForKey } from "./slide.ts";
import { tileOf } from "./tile.ts";
import { zoom } from "./zoom.ts";

type Props = {
    /** The images and gifs to look through. */
    items: MediaAttachment[];
    /** The one to start at. */
    index: number;
    /** Whether it is shown. Closing it goes back in the history, which clears this. */
    open: boolean;
};

let { items, index, open }: Props = $props();

let dialog = $state<HTMLDialogElement | null>(null);
let scroller = $state<HTMLUListElement | null>(null);
let closeButton = $state<HTMLButtonElement | null>(null);
let caption = $state<HTMLElement | null>(null);
// The slides are there only while it is shown, so a hidden gif doesn't play.
let shown = $state(false);
let current = $state(0);
let closing = false;
// The attachment it was opened at, whose tile gets focus back.
let openedAt: string | undefined;
// The shapes of the pictures it opened from, which their slides take before they load.
const tileRatios = $state<Record<string, number>>({});

const item = $derived<MediaAttachment | undefined>(items[current]);
const original = $derived(item === undefined ? undefined : fileOf(item));

const close = (): void => {
    if (closing || !open) return;

    closing = true;
    history.back();
};

const go = (to: number, behavior: ScrollBehavior): void => {
    current = to;
    scroller?.children[to]?.scrollIntoView({ inline: "center", block: "nearest", behavior });
};

const step = (to: number): void => go(to, prefersReducedMotion.current ? "instant" : "smooth");

const slideFrame = (at: number): HTMLElement | undefined =>
    scroller?.children[at]?.querySelector<HTMLElement>(".media-viewer__frame") ?? undefined;

const onkeydown = (event: KeyboardEvent): void => {
    if (
        event.target instanceof HTMLVideoElement || caption?.contains(event.target as Node) ||
        event.altKey || event.ctrlKey || event.metaKey
    ) {
        return;
    }

    const to = slideForKey(event.key, current, items.length, dialog?.matches(":dir(rtl)") ?? false);
    if (to === undefined) return;

    event.preventDefault();
    if (to !== current) step(to);
};

const show = async (): Promise<void> => {
    if (dialog === null || items.length === 0) return;

    const start = Math.min(Math.max(index, 0), items.length - 1);
    const tile = tileOf(items[start].id)?.picture;
    openedAt = items[start].id;
    closing = false;
    current = start;

    if (tile instanceof HTMLImageElement || tile instanceof HTMLVideoElement) {
        const ratio = loadedRatio(tile);
        if (ratio !== undefined) tileRatios[items[start].id] = ratio;
    }

    await zoom("opening", tile, () => slideFrame(current), async () => {
        shown = true;
        await tick();
        dialog?.showModal();
        go(start, "instant");
        closeButton?.focus();
    });
};

const hide = async (): Promise<void> => {
    if (dialog === null) return;

    const tile = item === undefined ? undefined : tileOf(item.id)?.picture;

    await zoom(
        "closing",
        tile === undefined ? undefined : slideFrame(current),
        () => tile,
        async () => {
            dialog?.close();
            // Without view transitions the dialog fades out first.
            await Promise.allSettled(dialog?.getAnimations().map(({ finished }) => finished) ?? []);
            shown = false;

            const button = (tileOf(openedAt ?? "") ?? (item && tileOf(item.id)))?.button;
            if (button?.isConnected) button.focus({ preventScroll: true });
        },
    );
};

// One at a time, so a close that comes mid-open waits for the open to end.
let wanted = false;
let queue: Promise<void> = Promise.resolve();
$effect(() => {
    wanted = open;
    queue = queue.then(async () => {
        if (dialog === null) return;

        if (wanted && !dialog.open) await show();
        else if (!wanted && (dialog.open || shown)) await hide();
    }).catch(reportError);
});

// The ground around the picture, where a press closes the viewer.
const onGround = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    target.closest(".media-viewer__frame, button, a, video, [role=region]") === null;
let pressedGround = false;

// The slide that is more than half in view is the current one.
$effect(() => {
    if (scroller === null) return;

    const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (entry.isIntersecting) current = Number((entry.target as HTMLElement).dataset.index);
        }
    }, { root: scroller, threshold: 0.5 });

    for (const slide of scroller.children) observer.observe(slide);

    return () => observer.disconnect();
});
</script>

<dialog
    bind:this={dialog}
    class="media-viewer"
    aria-label="Media"
    {onkeydown}
    onclose={close}
    oncancel={(event) => {
        event.preventDefault();
        close();
    }}
    onpointerdown={(event) => (pressedGround = onGround(event.target))}
    onclick={ (event) => {
        // A drag that starts on the picture and ends beside it doesn't count.
        if (pressedGround && onGround(event.target)) close();
    }}
>
    <MediaViewerBar
        {shown}
        position={items.length > 1 ? `${current + 1} of ${items.length}` : ""}
        {original}
        onClose={close}
        bind:closeButton
    />

    {#if shown}
        <div class="media-viewer__stage">
            <!-- The arrow keys move between slides already, so the scroller needs no tab stop. -->
            <ul class="media-viewer__slides" bind:this={scroller} tabindex="-1">
                {#each items as slide, at (slide.id)}
                    <li class="media-viewer__slide" data-index={at}>
                        {#if Math.abs(at - current) <= 1}
                            <MediaViewerSlide
                                {slide}
                                current={at === current}
                                known={tileRatios[slide.id]}
                            />
                        {/if}
                    </li>
                {/each}
            </ul>

            {#if items.length > 1}
                <MediaViewerSteps {current} count={items.length} onStep={step} />
            {/if}
        </div>

        <footer class="media-viewer__foot">
            {#if item?.description}
                {#key current}
                    <MediaViewerCaption text={item.description} bind:element={caption} />
                {/key}
            {/if}
        </footer>
    {/if}
</dialog>

<style>
@layer components {
    .media-viewer {
        display: grid;
        /* One screen wide, so a long caption can't widen the column. */
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr) auto;
        inset: 0;
        inline-size: 100%;
        max-inline-size: none;
        block-size: 100dvh;
        max-block-size: none;
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: 0;
        background: var(--viewer-ground);
        backdrop-filter: blur(var(--viewer-blur));
        color: var(--on-image);
        overflow: hidden;

        /* The plain fade, for when the view transition isn't there to run. */
        @supports (overlay: auto) {
            opacity: 0;
            pointer-events: none;
            transition:
                opacity var(--duration-exit) var(--ease-out),
                display var(--duration-exit) allow-discrete,
                overlay var(--duration-exit) allow-discrete;
        }

        &:not([open]) {
            display: none;
        }

        &[open] {
            opacity: 1;
            pointer-events: auto;
            transition: opacity var(--duration-base) var(--ease-out);
        }

        &::backdrop {
            background: transparent;
        }

        @starting-style {
            &[open] {
                opacity: 0;
            }
        }
    }

    /* The view transition fades it, so its own fade would show twice. */
    :global(:root:is(.media-opening, .media-closing)) .media-viewer {
        transition: none;
    }

    /* It covers the page, so the root's stable gutter would leave a strip beside it. */
    :global(html):has(.media-viewer[open]) {
        scrollbar-gutter: auto;
    }

    .media-viewer__stage {
        position: relative;
        min-block-size: 0;
    }

    /* As tall as the top bar at least, so the picture sits in the middle. */
    .media-viewer__foot {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        place-items: center;
        min-block-size: calc(var(--size-target) + 2 * var(--space-2));
        padding: var(--space-2) max(var(--space-4), env(safe-area-inset-left), env(safe-area-inset-right));
        padding-block-end: max(var(--space-2), env(safe-area-inset-bottom));
        overflow: clip;
        /* The picture glides instead of jumping when the next caption is taller or shorter. */
        interpolate-size: allow-keywords;
        transition: block-size var(--duration-base) var(--ease-out);
    }

    .media-viewer__slides {
        display: flex;
        block-size: 100%;
        margin: 0;
        padding: 0;
        list-style: none;
        overflow-x: auto;
        overflow-y: hidden;
        overscroll-behavior: contain;
        scroll-snap-type: x mandatory;
        scrollbar-width: none;

        &::-webkit-scrollbar {
            display: none;
        }
    }

    .media-viewer__slide {
        display: grid;
        flex: 0 0 100%;
        place-items: center;
        min-inline-size: 0;
        container-type: size;
        scroll-snap-align: center;
        scroll-snap-stop: always;

        /* Keeps the picture clear of the Previous and Next buttons, which show on these devices. */
        @media (hover: hover) and (pointer: fine) {
            padding-inline: calc(var(--size-target) + 2 * var(--space-3));
        }
    }
}
</style>
