/**
 * The line that says who is in a list.
 * @module
 */

import { counted } from "../../ui/status/labels.ts";

/** A piece of the line: a member, who is named there, or the text between. */
export type MemberPiece<T> =
    | { readonly type: "name"; readonly member: T }
    | { readonly type: "text"; readonly text: string };

/** The line in two parts, of which only the first may be cut short. */
export type MemberLine<T> = {
    readonly named: readonly MemberPiece<T>[];
    /** What counts the others, from the "and" on. Empty when everyone is named. */
    readonly rest: string;
};

/** How many members are named. */
const NAMED = 3;

const listFormat = new Intl.ListFormat("en-GB");

const restOf = (others: number, more: boolean): string | undefined => {
    if (more) return "others";
    if (others === 0) return undefined;

    return counted(others, "other");
};

/** The line for `members`, of whom there are more than those given when `more`. */
export const memberLine = <T>(members: readonly T[], more: boolean): MemberLine<T> => {
    if (members.length === 0) {
        return { named: [{ type: "text", text: "No members yet" }], rest: "" };
    }

    const named = members.slice(0, NAMED);
    const rest = restOf(members.length - named.length, more);
    const items = [...named.map(() => "name"), ...(rest === undefined ? [] : [rest])];
    let next = 0;
    const pieces = listFormat.formatToParts(items).map((part): MemberPiece<T> =>
        part.type === "element" && next < named.length
            ? { type: "name", member: named[next++] }
            : { type: "text", text: part.value }
    );
    // The rest comes last, after its "and".
    const end = rest === undefined ? pieces.length : -2;

    return {
        named: pieces.slice(0, end),
        rest: pieces.slice(end).map((piece) => piece.type === "text" ? piece.text : "").join(""),
    };
};
