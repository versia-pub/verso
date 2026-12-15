/**
 * What a profile shows of an account as text: its counts, join date and header.
 * @module
 */
import type { Account } from "../../api/mod.ts";

/** Whether `account` has a header of its own, not the one the server draws for those without. */
export const hasOwnHeader = (account: Pick<Account, "id" | "header">): boolean =>
    !URL.canParse(account.header) ||
    !new URL(account.header).pathname.endsWith(`/accounts/${account.id}/header.png`);

/** `value` for a count: in full up to 9,999, then shortened, like `12K`. */
export const formatCount = (value: number, locale?: string): string =>
    new Intl.NumberFormat(locale, value < 10_000 ? {} : { notation: "compact" }).format(value);

/** The month and year `createdAt` falls in, which is midnight UTC, like `May 2026`. */
export const joinedText = (createdAt: string, locale?: string): string =>
    new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" })
        .format(new Date(createdAt));

/** `color` if it is a hex colour, which a role may have, else undefined. */
export const roleColor = (color: string): string | undefined =>
    /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color) ? color : undefined;
