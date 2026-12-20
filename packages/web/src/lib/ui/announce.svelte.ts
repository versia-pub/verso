/**
 * The message the shared live region reads out.
 * @module
 */

let latest = $state({ text: "", id: 0 });
// Not state, so an effect that announces doesn't depend on the last message.
let count = 0;

/** The latest message. */
export const announcement = {
    get current(): { readonly text: string; readonly id: number } {
        return latest;
    },
};

/** Reads `text` out to screen readers, again even if it is the same as the last message. */
export const announce = (text: string): void => {
    latest = { text, id: ++count };
};
