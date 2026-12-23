/**
 * Opening a post by tapping its card.
 * @module
 */

/** What the card's content is made of that has its own use for a click. */
export const interactiveSelector =
    "a, button, input, textarea, select, label, form, summary, details, video, audio, " +
    "[role=button], [role=menuitem], [role=switch], [role=checkbox], [role=option], " +
    "[contenteditable], [popover], .status-media, .status-quote";

/** What a click was, apart from the page it happened in. */
export type Tap = {
    readonly button: number;
    readonly insideInteractive: boolean;
    readonly hasSelection: boolean;
};

/** Whether a click on a post card should open the post. */
export const tapOpens = ({ button, insideInteractive, hasSelection }: Tap): boolean =>
    button === 0 && !insideInteractive && !hasSelection;

/** How a click that opens the post should open it: in a new tab, in this one, or not at all. */
export const tapTarget = (
    event: Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey">,
): "tab" | "here" | "none" => {
    if (event.shiftKey || event.altKey) return "none";

    return event.ctrlKey || event.metaKey ? "tab" : "here";
};

/** Reads `event` and `card` for what `tapOpens` needs. */
export const readTap = (event: MouseEvent, card: Element): Tap => {
    const target = event.target instanceof Element ? event.target : undefined;
    const closest = target?.closest(interactiveSelector);
    const selection = globalThis.getSelection();

    return {
        button: event.button,
        insideInteractive: closest !== null && closest !== undefined && card.contains(closest),
        // A selection elsewhere on the page shouldn't stop a tap here.
        hasSelection: selection !== null && !selection.isCollapsed &&
            selection.toString() !== "" && selection.containsNode(card, true),
    };
};
