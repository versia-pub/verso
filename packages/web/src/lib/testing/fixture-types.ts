/** A fixture for the test of `importRunes`: a plain module whose only import is of types. */
import type { Shape } from "./fixture-label.svelte.ts";

export type { Shape } from "./fixture-label.svelte.ts";

export const where = import.meta.url;

export const shaped = (text: string): Shape => ({ text });
