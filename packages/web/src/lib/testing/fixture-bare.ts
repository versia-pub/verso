/** A fixture for the test of `importRunes`: a plain module that imports bare specifiers and a rune module. */
import { basename } from "node:path";
import { untrack } from "svelte";
import { Label } from "./fixture-label.svelte.ts";

export const named = (path: string): string => {
    const label = new Label();
    label.text = basename(path);

    return untrack(() => label.text);
};
