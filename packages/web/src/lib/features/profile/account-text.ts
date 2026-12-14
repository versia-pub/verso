/**
 * What a profile shows of an account as text: its name, counts and join date.
 * @module
 */
import type { Account } from "../../api/mod.ts";
import { emojiParts } from "../../ui/status/emoji.ts";

/** The name to show for `account`: its display name, or its username if it has none. */
export const nameOf = (account: Pick<Account, "display_name" | "username">): string =>
    account.display_name.trim() === "" ? account.username : account.display_name;

/** The name of `account` for a title or a screen reader, with its custom emojis left out. */
export const plainNameOf = (
    account: Pick<Account, "display_name" | "username" | "emojis">,
): string => {
    const plain = emojiParts(account.display_name, account.emojis)
        .map((part) => part.type === "text" ? part.text : "")
        .join("")
        .replace(/\s+/g, " ")
        .trim();

    return plain === "" ? account.username : plain;
};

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
