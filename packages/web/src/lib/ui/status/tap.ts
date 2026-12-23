/**
 * Opening a post by tapping its card, and its menu by right-clicking it.
 * @module
 */
import type { Attachment } from "svelte/attachments";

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
    /** Whether a popover was open at the press, which the click then only closes. */
    readonly dismissing: boolean;
};

/** Whether a click on a post card should open the post. */
export const tapOpens = ({ button, insideInteractive, hasSelection, dismissing }: Tap): boolean =>
    button === 0 && !insideInteractive && !hasSelection && !dismissing;

/**
 * Whether a popover is open that a press outside it light-dismisses. Read it at `pointerdown`, as
 * the release closes the popover before the click.
 */
export const popoverOpen = (page: Pick<ParentNode, "querySelector">): boolean =>
    page.querySelector("[popover=auto]:popover-open") !== null;

/** How a click that opens the post should open it: in a new tab, in this one, or not at all. */
export const tapTarget = (
    event: Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey">,
): "tab" | "here" | "none" => {
    if (event.shiftKey || event.altKey) return "none";

    return event.ctrlKey || event.metaKey ? "tab" : "here";
};

/** Reads `event` and `card` for what a click or right-click on the card depends on. */
export const readTap = (event: MouseEvent, card: Element): Omit<Tap, "dismissing"> => {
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

/** What a `contextmenu` event on a post card was, apart from the page it happened in. */
export type RightClick = {
    readonly shiftKey: boolean;
    readonly insideInteractive: boolean;
    readonly hasSelection: boolean;
    /** The event's, which not every browser gives. */
    readonly pointerType: string | undefined;
    /** Whether the primary pointer can hover, which stands in for a missing `pointerType`. */
    readonly canHover: boolean;
    readonly hasMenu: boolean;
};

/** Whether a right-click opens the post's menu, in place of the browser's. */
export const rightClickOpens = (
    { shiftKey, insideInteractive, hasSelection, pointerType, canHover, hasMenu }: RightClick,
): boolean =>
    hasMenu && !shiftKey && !insideInteractive && !hasSelection &&
    (pointerType ? pointerType === "mouse" : canHover);

/**
 * Calls `open` once no button is held. Linux and macOS send `contextmenu` on the press, and the
 * release that follows would light-dismiss a popover opened before it.
 */
export const afterRelease = (buttons: number, page: EventTarget, open: () => void): void => {
    if (buttons === 0) {
        open();
        return;
    }

    const waiting = new AbortController();
    const options = { capture: true, signal: waiting.signal };
    page.addEventListener("pointerup", () => {
        waiting.abort();
        // After the light dismiss that this release does.
        setTimeout(open);
    }, options);
    page.addEventListener("pointercancel", () => waiting.abort(), options);
};

/** Opens a card's menu at the pointer on right-click, if it has one to open. */
export const menuOnRightClick = (
    openAt: ((x: number, y: number) => void) | undefined,
): Attachment<HTMLElement> =>
(card) => {
    // Read at the press, as macOS then selects the word under a right-click.
    let selected: boolean | undefined;

    const onpointerdown = (event: PointerEvent): void => {
        selected = readTap(event, card).hasSelection;
    };
    const oncontextmenu = (event: MouseEvent): void => {
        const { insideInteractive, hasSelection } = readTap(event, card);
        const opens = rightClickOpens({
            shiftKey: event.shiftKey,
            insideInteractive,
            hasSelection: selected ?? hasSelection,
            pointerType: "pointerType" in event ? String(event.pointerType) : undefined,
            canHover: matchMedia("(hover: hover)").matches,
            hasMenu: openAt !== undefined,
        });
        selected = undefined;
        if (!opens) return;

        event.preventDefault();
        // What was selected only by this click.
        if (hasSelection) globalThis.getSelection()?.removeAllRanges();
        const { clientX, clientY } = event;
        afterRelease(event.buttons, globalThis, () => openAt?.(clientX, clientY));
    };
    card.addEventListener("pointerdown", onpointerdown);
    card.addEventListener("contextmenu", oncontextmenu);

    return () => {
        card.removeEventListener("pointerdown", onpointerdown);
        card.removeEventListener("contextmenu", oncontextmenu);
    };
};
