import { prefersReducedMotion } from "svelte/motion";

// These match --duration-exit and --duration-base in tokens.css.
export const EXIT = 150;
export const BASE = 200;

/** The duration for a Svelte transition: none when the viewer prefers reduced motion. */
export const motionMs = (ms: number): number => prefersReducedMotion.current ? 0 : ms;
