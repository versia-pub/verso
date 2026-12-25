/**
 * Whether a back link should go back in the history, which keeps the page behind it as it was.
 * @module
 */
import { hasModifier } from "../ui/modifiers.ts";

/** Whether this app has an entry before the current one, whose place is `index`. */
export const hasEarlierEntry = (index: number | undefined): boolean =>
    index !== undefined && index > 0;

/**
 * Whether clicking a back link should go back in the history rather than follow its href.
 * `index` is the current entry's place among this origin's entries, if the browser says.
 * @see https://developer.mozilla.org/en-US/docs/Web/API/NavigationHistoryEntry/index
 */
export const backTakesHistory = (
    event: Pick<MouseEvent, "button" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">,
    index: number | undefined,
): boolean =>
    hasEarlierEntry(index) && event.button === 0 &&
    !hasModifier(event);
