/**
 * Scheduling a status for later.
 * @module
 */

/** How far ahead the server takes a scheduled time, in milliseconds. */
export const SCHEDULE_LEAD_MS = 5 * 60_000;

/** `SCHEDULE_LEAD_MS` in words, to finish a sentence. */
export const SCHEDULE_LEAD_TEXT = "at least 5 minutes from now";

/** `"soon"` when `scheduledAt` is set and less than the lead ahead of `now`. */
export const scheduleProblem = (scheduledAt: string | null, now: Date): "soon" | undefined =>
    scheduledAt !== null && new Date(scheduledAt).getTime() - now.getTime() < SCHEDULE_LEAD_MS
        ? "soon"
        : undefined;

const pad = (value: number): string => String(value).padStart(2, "0");

/** The local time of `iso`, as a `datetime-local` input takes it. */
export const toLocalInput = (iso: string): string => {
    const date = new Date(iso);

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
        `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** The ISO time of a `datetime-local` input's `value`, or null if it is empty or invalid. */
export const fromLocalInput = (value: string): string | null => {
    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/** `iso` as a short date and time in the local time zone, like "Tue 9 Dec, 14:30". */
export const formatScheduled = (iso: string, locale?: string): string =>
    new Intl.DateTimeFormat(locale, {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
    }).format(new Date(iso));
