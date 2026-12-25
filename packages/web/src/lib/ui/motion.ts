import { cubicOut } from "svelte/easing";
import { prefersReducedMotion } from "svelte/motion";
import { fade, fly, type TransitionConfig } from "svelte/transition";

// These match --duration-exit, --duration-base, --duration-spring and --ease-out in tokens.css.
export const EXIT = 150;
export const BASE = 200;
const SPRING = 350;
export const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";

/** The duration for a Svelte transition: none when the viewer prefers reduced motion. */
export const motionMs = (ms: number): number => prefersReducedMotion.current ? 0 : ms;

/** The transition of content that appears: it fades in and rises 4px. */
export const reveal = (node: Element): ReturnType<typeof fly> =>
    fly(node, { y: 4, duration: motionMs(BASE) });

/** The transition of content that leaves: it fades out. */
export const conceal = (node: Element): ReturnType<typeof fade> =>
    fade(node, { duration: motionMs(EXIT) });

/**
 * The transition of a block that opens and closes by height and opacity. `from` is the CSS
 * length it is closed to, which is nothing unless the space above what follows must stay.
 */
export const collapse = (node: HTMLElement, { from = "0px" } = {}): TransitionConfig => {
    const { height } = getComputedStyle(node);

    return {
        duration: motionMs(BASE),
        easing: cubicOut,
        css: (t) =>
            `overflow: clip; height: calc(${from} + ${t} * (${height} - ${from})); opacity: ${t};`,
    };
};

/**
 * Grows a row that arrived in a list from nothing to its height. With `interpolate-size:
 * allow-keywords` on the row, it follows content that loads meanwhile.
 */
export const grow = (node: HTMLElement): void => {
    if (prefersReducedMotion.current) return;

    const height = CSS.supports("interpolate-size", "allow-keywords")
        ? "auto"
        : `${node.offsetHeight}px`;

    node.animate([
        { height: 0, opacity: 0, overflow: "clip" },
        { opacity: 1, offset: BASE / SPRING },
        { height, opacity: 1, overflow: "clip" },
    ], { duration: SPRING, easing: EASE_OUT });
};

/**
 * Springs a pill added to a list on screen in from below. As a local `in:` transition it doesn't
 * play when the list is first rendered.
 */
export const springUp = (node: Element): TransitionConfig => {
    if (prefersReducedMotion.current) return {};

    const spring = getComputedStyle(node).getPropertyValue("--ease-spring");
    node.animate({ translate: ["0 8px", "0 0"] }, { duration: SPRING, easing: spring });
    node.animate({ opacity: [0, 1] }, { duration: BASE, easing: EASE_OUT });

    return {};
};

/** Resolves once the CSS transitions on `node`, its pseudo-elements and children have ended. */
export const transitionsEnded = async (node: Element): Promise<void> => {
    const running = node.getAnimations({ subtree: true }).filter((animation) =>
        animation instanceof CSSTransition
    );

    await Promise.allSettled(running.map((animation) => animation.finished));
};
