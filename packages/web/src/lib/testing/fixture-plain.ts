/** A fixture for the test of `importRunes`: a plain module that uses a rune module. */
import { Label } from "./fixture-label.svelte.ts";

export const labelled = (text: string): Label => {
    const label = new Label();
    label.text = text;

    return label;
};
