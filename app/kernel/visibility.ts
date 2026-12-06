/**
 * Who can see a status: everyone; everyone but not in public timelines; followers; or mentioned
 * users. Statuses have one, and accounts have one their statuses get by default.
 * @module
 */
export type Visibility = "public" | "unlisted" | "private" | "direct";

const widths: readonly Visibility[] = ["direct", "private", "unlisted", "public"];

/** Whether `a` shows a status to more people than `b`. */
export const isWider = (a: Visibility, b: Visibility): boolean =>
    widths.indexOf(a) > widths.indexOf(b);
