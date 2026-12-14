/**
 * The facts about an account that a profile shows in a row of chips: pronouns, birthday, location
 * and time zone.
 * @module
 */
import type { Account } from "../../api/mod.ts";

/** One chip: `text`, and `detail` for what explains it. */
export type Chip = {
    readonly kind: "pronouns" | "birthday" | "location" | "timezone";
    readonly text: string;
    readonly detail?: string;
};

/** What the chips depend on that isn't in the account. */
export type ChipContext = {
    /** The viewer's language, like `en-GB`. */
    readonly language: string;
    /** The time the chips are for. */
    readonly now: Date;
    /** The viewer's time zone, as an IANA name. */
    readonly viewerZone: string;
};

/**
 * The pronouns in the viewer's `language`, or else in its primary language (`en` for `en-AU`), or
 * else in a variant of it, or else the first.
 */
export const pronounsOf = (
    pronouns: Readonly<Record<string, string>> | undefined,
    language: string,
): string | undefined => {
    const entries = Object.entries(pronouns ?? {})
        .map(([tag, value]) => [tag.toLowerCase(), value.trim()] as const)
        .filter(([, value]) => value !== "");
    const wanted = language.toLowerCase();
    const primary = wanted.split("-")[0];
    const match = entries.find(([tag]) => tag === wanted) ??
        (primary === "" ? undefined : entries.find(([tag]) => tag === primary)) ??
        (primary === "" ? undefined : entries.find(([tag]) => tag.split("-")[0] === primary));

    return (match ?? entries[0])?.[1];
};

/** The days of each month, with 29 for February, which a birthday without a year may be. */
const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const isLeap = (year: number): boolean => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

/**
 * The day and month of `birthday`, `YYYY-MM-DD` or `--MM-DD`, in `locale`, like `12 May`. The year
 * is never shown. Undefined if it isn't a real date.
 */
export const birthdayText = (
    birthday: string | null | undefined,
    locale?: string,
): string | undefined => {
    const [, year, month, day] = /^(?:(\d{4})|-)-(\d{2})-(\d{2})$/.exec(birthday ?? "") ?? [];
    if (month === undefined || day === undefined) return undefined;

    const [m, d] = [Number(month), Number(day)];
    if (m < 1 || m > 12 || d < 1 || d > DAYS[m - 1]) return undefined;
    if (m === 2 && d === 29 && year !== undefined && !isLeap(Number(year))) return undefined;

    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" })
        .format(new Date(Date.UTC(2000, m - 1, d)));
};

/** The minutes `zone` is ahead of UTC at `at`, or undefined if `zone` isn't a time zone. */
export const offsetMinutes = (zone: string, at: Date): number | undefined => {
    try {
        const parts = new Intl.DateTimeFormat("en-US", {
            timeZone: zone,
            hourCycle: "h23",
            year: "numeric",
            month: "numeric",
            day: "numeric",
            hour: "numeric",
            minute: "numeric",
            second: "numeric",
        }).formatToParts(at);
        const part = (type: string): number =>
            Number(parts.find((each) => each.type === type)?.value);
        const local = Date.UTC(
            part("year"),
            part("month") - 1,
            part("day"),
            part("hour"),
            part("minute"),
            part("second"),
        );

        return Math.round((local - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
    } catch (error) {
        if (error instanceof RangeError) return undefined;

        throw error;
    }
};

const span = (minutes: number): string => {
    const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];

    return [hours > 0 ? `${hours} h` : "", rest > 0 ? `${rest} min` : ""].filter(Boolean).join(" ");
};

/** How far `minutes` is from the viewer's time, like `1 h ahead of you`. */
export const differenceText = (minutes: number): string => {
    if (minutes === 0) return "same time as you";

    return `${span(Math.abs(minutes))} ${minutes > 0 ? "ahead of" : "behind"} you`;
};

/**
 * The chip for the time zone `zone`: the time there now, and its name with how far it is from the
 * viewer. Only the name if it isn't a time zone.
 */
export const timezoneChip = (
    zone: string,
    { language, now, viewerZone }: ChipContext,
): Chip => {
    const name = zone.trim();
    const there = offsetMinutes(name, now);
    if (there === undefined) return { kind: "timezone", text: name };

    const here = offsetMinutes(viewerZone, now);
    const time = new Intl.DateTimeFormat(language, {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: name,
    }).format(now);

    return {
        kind: "timezone",
        text: time,
        detail: here === undefined ? name : `${name} · ${differenceText(there - here)}`,
    };
};

/** The chips of `account`, in order. A fact it hasn't given, or gave as blank, has none. */
export const profileChips = (
    account: Pick<Account, "pronouns" | "birthday" | "location" | "timezone">,
    context: ChipContext,
): Chip[] => {
    const chips: Chip[] = [];
    const pronouns = pronounsOf(account.pronouns, context.language);
    const birthday = birthdayText(account.birthday, context.language);
    const location = account.location?.trim();
    const zone = account.timezone?.trim();

    if (pronouns !== undefined) chips.push({ kind: "pronouns", text: pronouns });
    if (birthday !== undefined) chips.push({ kind: "birthday", text: birthday });
    if (location) chips.push({ kind: "location", text: location });
    if (zone) chips.push(timezoneChip(zone, context));

    return chips;
};
