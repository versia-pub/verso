/**
 * The events a drag of the tiles in a media list listens to.
 * @module
 */

/** What the listeners ask of the drag, and tell it. */
export type DragHandlers = {
    down: (event: PointerEvent) => void;
    move: (event: PointerEvent) => void;
    up: (event: PointerEvent) => void;
    cancel: (event: PointerEvent) => void;
    key: (event: KeyboardEvent) => void;
    /** Whether a tile is being dragged, so text mustn't be selected and a finger mustn't scroll. */
    dragging: () => boolean;
    /** Whether a finger is down on a tile, so its long press mustn't open the browser's menu. */
    touching: () => boolean;
    /** Whether clicks are being swallowed, so the one a drag ends with opens nothing. */
    swallowing: () => boolean;
};

/** Listens on `list` and the window, and returns what stops it. */
export const listen = (list: HTMLElement, handlers: DragHandlers): () => void => {
    const abort = new AbortController();
    const on = (
        target: EventTarget,
        type: string,
        listener: (event: never) => void,
        options: AddEventListenerOptions = {},
    ): void =>
        target.addEventListener(type, listener as EventListener, {
            ...options,
            signal: abort.signal,
        });

    on(list, "pointerdown", handlers.down);
    on(window, "pointermove", handlers.move);
    on(window, "pointerup", handlers.up);
    on(window, "pointercancel", handlers.cancel);
    on(window, "keydown", handlers.key, { capture: true });
    on(window, "selectstart", (event: Event) => {
        if (handlers.dragging()) event.preventDefault();
    });
    // A finger that is dragging mustn't scroll the page. Chrome only honours this when not passive.
    on(list, "touchmove", (event: TouchEvent) => {
        if (handlers.dragging()) event.preventDefault();
    }, { passive: false });
    on(list, "contextmenu", (event: Event) => {
        if (handlers.touching()) event.preventDefault();
    });
    on(list, "click", (event: Event) => {
        if (!handlers.swallowing()) return;

        event.stopPropagation();
        event.preventDefault();
    }, { capture: true });

    return () => abort.abort();
};
