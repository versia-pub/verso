/** How close a draft is to the limit. */
export type Level = "none" | "near" | "over";

/** The share of the limit, from the end, in which the count shows. */
const NEAR = 0.1;

/** The share of the limit that is used, from 0 to 1. A limit of 0 or less counts as full. */
export const fillOf = (remaining: number, max: number): number =>
    max <= 0 ? 1 : Math.min(1, Math.max(0, (max - remaining) / max));

/** Whether the draft is within the last tenth of the limit, or past it. */
export const levelOf = (remaining: number, max: number): Level =>
    remaining < 0 ? "over" : remaining <= Math.max(0, max) * NEAR ? "near" : "none";

/** What fills the count's slot: the ring, or in the last tenth and past the limit the number left. */
export const slotOf = (remaining: number, max: number): "ring" | "number" =>
    levelOf(remaining, max) === "none" ? "ring" : "number";

/** The number shown, capped at "-999+" so it fits the narrowest footer. */
export const countLabel = (
    remaining: number,
): string => (remaining < -999 ? "-999+" : String(remaining));

/** What to announce when the level changes from `before`, or nothing when it hasn't changed. */
export const announcementFor = (before: Level, level: Level, remaining: number): string => {
    if (level === before) return "";
    if (level === "over") return `${-remaining} characters over the limit`;
    if (level === "near") return `${remaining} characters left`;

    return "";
};
