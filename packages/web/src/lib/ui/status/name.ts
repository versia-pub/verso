/**
 * The name an account is shown by, with or without its custom emojis.
 * @module
 */
import type { Account } from "../../api/mod.ts";
import { emojiParts } from "./emoji.ts";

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
