import { prefersReducedMotion } from "svelte/motion";
import { fade, fly } from "svelte/transition";

// These match --duration-exit and --duration-base in tokens.css.
export const EXIT = 150;
export const BASE = 200;

/** The duration for a Svelte transition: none when the viewer prefers reduced motion. */
export const motionMs = (ms: number): number => prefersReducedMotion.current ? 0 : ms;

/** The transition of content that appears: it fades in and rises 4px. */
export const reveal = (node: Element): ReturnType<typeof fly> =>
    fly(node, { y: 4, duration: motionMs(BASE) });

/** The transition of content that leaves: it fades out. */
export const conceal = (node: Element): ReturnType<typeof fade> =>
    fade(node, { duration: motionMs(EXIT) });

/** Resolves once the CSS transitions on `node`, its pseudo-elements and children have ended. */
export const transitionsEnded = async (node: Element): Promise<void> => {
    const running = node.getAnimations({ subtree: true }).filter((animation) =>
        animation instanceof CSSTransition
    );

    await Promise.allSettled(running.map((animation) => animation.finished));
};
