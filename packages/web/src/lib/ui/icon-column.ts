/**
 * Telling when the left column is narrowed to icons, so what it says in words needs a tooltip.
 * @module
 */
import { MediaQuery } from "svelte/reactivity";

/** Whether the left column shows icons. Matches the media queries of its components. */
export const iconColumn = new MediaQuery("43.75em <= width < 61.25em");

/** The tooltip that says `words` while only an icon shows. */
export const iconTitle = (words: string): string | undefined =>
    iconColumn.current ? words : undefined;
