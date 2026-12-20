import { SvelteSet } from "svelte/reactivity";

/** The ids of the statuses whose content warning the viewer opened, which outlast their rows. */
export const openedWarnings = new SvelteSet<string>();

/** The ids of the statuses whose sensitive media the viewer showed, which outlast their rows. */
export const revealedMedia = new SvelteSet<string>();
