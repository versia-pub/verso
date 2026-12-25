/**
 * Closing by the system's own gesture, such as Android's Back.
 * @module
 */

// Missing from TypeScript's DOM types.
declare class CloseWatcher {
    onclose: (() => void) | null;
    destroy(): void;
}

/** Calls `onClose` when the system asks to close, where the browser says so, until it is ended. */
export const watchClose = (onClose: () => void): () => void => {
    if (!("CloseWatcher" in globalThis)) return () => {};

    const watcher = new CloseWatcher();
    watcher.onclose = onClose;

    return () => watcher.destroy();
};
