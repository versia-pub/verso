/**
 * Where focus goes after a follow request is answered.
 * @module
 */
import { tick } from "svelte";

/** Moves focus from the answered row `id` of `list` to the next open request, else the previous, else its outcome. */
export const focusAfterAnswer = async (
    list: HTMLElement | undefined,
    id: string,
): Promise<void> => {
    await tick();

    const row = list?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    const active = document.activeElement;
    if (active !== document.body && !row?.contains(active)) return;

    const open = (step: "nextElementSibling" | "previousElementSibling") => {
        for (let item = row?.[step]; item; item = item[step]) {
            const button = item.querySelector<HTMLElement>(".notification-request__actions button");
            if (button) return button;
        }
    };
    (open("nextElementSibling") ?? open("previousElementSibling") ??
        row?.querySelector<HTMLElement>(".notification-request__outcome"))?.focus();
};
