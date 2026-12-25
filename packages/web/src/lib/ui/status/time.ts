/**
 * How long ago a status was posted, how long a poll has left, and durations in words.
 * @module
 */
import { counted } from "./labels.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Days before a status's age is shown as a date. */
const DATE_AFTER_DAYS = 7;

/** The largest whole unit in `ms`, like `5m`, `3h` or `2d`. */
const short = (ms: number): string => {
    if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m`;
    if (ms < DAY) return `${Math.floor(ms / HOUR)}h`;

    return `${Math.floor(ms / DAY)}d`;
};

/** The age of `iso` at `now`, like `now`, `5m`, `3h` or `2d`, and then a short date. */
export const relativeTime = (iso: string, now: Date, locale?: string): string => {
    const then = new Date(iso);
    const age = now.getTime() - then.getTime();

    if (age < MINUTE) return "now";
    if (age < DATE_AFTER_DAYS * DAY) return short(age);

    return then.toLocaleDateString(locale, {
        day: "numeric",
        month: "short",
        year: then.getFullYear() === now.getFullYear() ? undefined : "numeric",
    });
};

/** The date and time of `iso`, for a tooltip. */
export const fullTime = (iso: string, locale?: string): string =>
    new Date(iso).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

/** What a link to a status is named: its age and the full time it was posted. */
export const postedLabel = (iso: string, now: Date, locale?: string): string =>
    `${relativeTime(iso, now, locale)}, posted ${fullTime(iso, locale)}`;

const units = [
    { seconds: 86_400, noun: "day" },
    { seconds: 3_600, noun: "hour" },
];

/** `seconds` in days or hours if they divide it, or else in minutes, rounded and at least one. */
export const durationLabel = (seconds: number): string => {
    const unit = units.find((candidate) => seconds % candidate.seconds === 0);
    if (unit !== undefined) return counted(seconds / unit.seconds, unit.noun);

    return counted(Math.max(1, Math.round(seconds / 60)), "minute");
};

/** How long until `iso` at `now`, like `5m`, `3h` or `2d`, and at least `1m`. */
export const remaining = (iso: string, now: Date): string =>
    short(Math.max(new Date(iso).getTime() - now.getTime(), MINUTE));
