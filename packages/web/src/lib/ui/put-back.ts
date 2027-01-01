/**
 * Putting a control back on its value when a change to it is refused.
 * @module
 */
import { tick } from "svelte";

/** Checks only the radio of `picked`'s group that has `value()`, once the change has settled. */
export const settleRadios = async (
    picked: HTMLInputElement,
    value: () => string,
): Promise<void> => {
    await tick();

    const radios = picked.closest("[role=radiogroup]")
        ?.querySelectorAll<HTMLInputElement>("input[type=radio]");
    for (const radio of radios ?? []) radio.checked = radio.value === value();
};
