import type { Account, CustomEmoji, PartialAccountWithAvatar } from "../api/mod.ts";
import { nameOf } from "./status/name.ts";

/** An account as a row names it, known in full or in part, which `person.svelte` draws. */
export type Person = {
    readonly id: string;
    /** The display name, or the username without one, or the handle of an account known in part. */
    readonly name: string;
    /** The emojis in `name`. */
    readonly emojis: readonly CustomEmoji[];
    readonly acct: string;
    /** The account's profile in the app. Not known for an account that isn't in the store. */
    readonly href: string | undefined;
    readonly avatar: string | undefined;
};

/** The account `id`, from the fullest of `full` and `partial` there is. */
export const personOf = (
    id: string,
    full: Account | undefined,
    partial?: PartialAccountWithAvatar,
): Person => {
    if (full !== undefined) {
        return {
            id,
            name: nameOf(full),
            emojis: full.emojis,
            acct: full.acct,
            href: `/@${full.acct}`,
            avatar: full.avatar_static,
        };
    }

    return {
        id,
        name: partial?.acct ?? "Someone",
        emojis: [],
        acct: partial?.acct ?? "",
        href: partial && `/@${partial.acct}`,
        avatar: partial?.avatar_static,
    };
};
