/**
 * Whether a back link should go back in the history, which keeps the page behind it as it was.
 * @module
 */

/**
 * Whether clicking a back link should go back in the history rather than follow its href.
 * `index` is the current entry's place among this origin's entries, if the browser says.
 * @see https://developer.mozilla.org/en-US/docs/Web/API/NavigationHistoryEntry/index
 */
export const backTakesHistory = (
    event: Pick<MouseEvent, "button" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">,
    index: number | undefined,
): boolean =>
    index !== undefined && index > 0 && event.button === 0 &&
    !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey);
