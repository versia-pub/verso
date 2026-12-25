/**
 * The modifier keys of a click or key press.
 * @module
 */

/** Whether Ctrl, Meta, Shift or Alt is held. */
export const hasModifier = (
    event: Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey">,
): boolean => event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
