/**
 * What happens to a follow request's row once it is answered: where focus goes and how it leaves.
 * @module
 */
import { tick } from "svelte";
import type { TransitionConfig } from "svelte/transition";
import { collapse } from "../../ui/motion.ts";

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

/** An out-transition that collapses the rows of answered requests and moves focus in one to `focus()`. */
export const collapseAnswered = (options: {
    ids: () => readonly string[];
    answered: (id: string) => boolean;
    focus: () => HTMLElement | undefined;
}): (row: HTMLElement, id: string) => TransitionConfig => {
    // The answered rows that left the list.
    const collapsing = new Set<string>();
    let listed: readonly string[] = [];

    // Runs before the rows are removed. A transition can't read this safely, since its component may be going.
    $effect.pre(() => {
        const ids = options.ids();
        const kept = new Set(ids);
        for (const id of listed) {
            if (!kept.has(id) && options.answered(id)) collapsing.add(id);
        }

        listed = ids;
    });

    return (row, id) => {
        if (!collapsing.delete(id)) return { duration: 0 };

        if (row.contains(document.activeElement)) {
            void tick().then(() => options.focus()?.focus({ preventScroll: true }));
        }

        return collapse(row);
    };
};
