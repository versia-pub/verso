/**
 * The addresses of list timelines, and the name of any timeline by its address.
 * @module
 */
import { timelineLabel } from "../../routes/timelines.ts";
import type { ListsState } from "./lists-state.svelte.ts";

type Lists = Pick<ListsState, "find"> | undefined;

/** The page of the list `id`. */
export const listHref = (id: string): string => `/lists/${id}`;

const listIdOf = (href: string): string | undefined => /^\/lists\/([^/]+)$/.exec(href)?.[1];

/** Whether `href` is a timeline that the switcher lists, a list's included. */
export const isTimeline = (href: string): boolean =>
    listIdOf(href) !== undefined || timelineLabel(href) !== undefined;

/** The name of the timeline at `href`, or undefined if there is none or its list isn't known. */
export const timelineName = (href: string, lists: Lists): string | undefined => {
    const id = listIdOf(href);

    return id === undefined ? timelineLabel(href) : lists?.find(id)?.title;
};

/** What the button that goes back to the timeline at `href` says. */
export const backLabel = (href: string, lists: Lists): string => {
    const name = timelineName(href, lists);

    return name === undefined ? "Back" : `Back to ${name}`;
};
