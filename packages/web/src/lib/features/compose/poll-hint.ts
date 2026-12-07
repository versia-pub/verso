/**
 * The characters left in a poll option, shown once it is nearly full.
 * @module
 */
import { countText } from "./count.ts";

/** Where the hint appears, as a share of the most characters an option may have. */
const showFrom = 0.8;

/** What to tell the viewer about `option`, or `undefined` while it is far from the limit. */
export const optionHint = (
    option: string,
    max: number,
): { readonly label: string; readonly over: boolean } | undefined => {
    const length = countText(option);
    if (length <= max * showFrom) return undefined;

    const left = max - length;

    return left >= 0
        ? { label: `${left} left`, over: false }
        : { label: `${-left} over`, over: true };
};
