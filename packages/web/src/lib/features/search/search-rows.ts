/**
 * Which rows the search drop-down has, and which of them is highlighted.
 * @module
 */
import type { Account, Tag } from "../../api/mod.ts";
import { nextIndex } from "../../ui/roving.ts";
import { counted } from "../../ui/status/labels.ts";
import { quoted } from "../../ui/status/plain-text.ts";
import { findsPeople, searchHref, type SearchText, tagHref, TOO_SHORT } from "./query.ts";
import type { Suggestions } from "./search-state.svelte.ts";

/** A row of the drop-down: a link, with an `id` that stays while it stands for the same thing. */
export type SearchRow =
    & { readonly id: string; readonly href: string }
    & (
        | { readonly kind: "person"; readonly account: Account }
        | { readonly kind: "tag"; readonly tag: Tag }
        /** Searches for the text. */
        | { readonly kind: "search"; readonly label: string }
        /** Searches for an address or a link on the server it names. */
        | { readonly kind: "lookup"; readonly host: string; readonly q: string }
        /** Opens a page of this server. */
        | { readonly kind: "page"; readonly path: string }
    );

/** What the drop-down shows, from top to bottom. */
export type SearchList = {
    readonly people: readonly SearchRow[];
    readonly tags: readonly SearchRow[];
    /** Says that the search found nothing. */
    readonly note?: string;
    /** The row for the text itself, which a blank field has none of. */
    readonly last?: SearchRow;
};

const lastRow = (found: SearchText, signedIn: boolean): SearchRow => {
    const id = "last";
    if (found.kind === "page") return { id, kind: "page", href: found.path, path: found.path };

    const { kind, q } = found;
    const href = searchHref(q);
    if (signedIn && kind !== "text") return { id, kind: "lookup", href, host: found.host, q };

    const label = signedIn ? `Search posts for ${quoted(q)}` : `Search for ${quoted(q)}`;

    return { id, kind: "search", href, label };
};

/** The note under a search that found nothing, which names the text it was for. */
const noteOf = (suggestions: Suggestions, signedIn: boolean): string | undefined => {
    const { for: q, people, tags } = suggestions;
    if (people.length > 0 || tags.length > 0) return undefined;

    return findsPeople({ kind: "text", q }, signedIn)
        ? `No people or tags match ${quoted(q)}.`
        : `No tags match ${quoted(q)}. ${TOO_SHORT}`;
};

/**
 * The drop-down for what the text asks for. `suggestions` may still be those of earlier text, which
 * stay until the next ones are in.
 */
export const searchList = (
    found: SearchText | undefined,
    suggestions: Suggestions | undefined,
    signedIn: boolean,
): SearchList => {
    if (found === undefined) return { people: [], tags: [] };

    const last = lastRow(found, signedIn);
    const suggests = found.kind === "text" || found.kind === "address";
    if (!suggests || suggestions === undefined) return { people: [], tags: [], last };

    return {
        people: suggestions.people.map((account) => ({
            id: `person-${account.id}`,
            kind: "person",
            href: `/@${account.acct}`,
            account,
        })),
        tags: suggestions.tags.map((tag) => ({
            id: `tag-${tag.name}`,
            kind: "tag",
            href: tagHref(tag.name),
            tag,
        })),
        note: found.kind === "text" ? noteOf(suggestions, signedIn) : undefined,
        last,
    };
};

/** Every row of `list`, in the order the arrows go through them. */
export const rowsOf = ({ people, tags, last }: SearchList): readonly SearchRow[] => [
    ...people,
    ...tags,
    ...(last === undefined ? [] : [last]),
];

/** The row Enter opens: the one `chosen` with the arrows while it is there, or else the last. */
export const highlightedRow = (
    rows: readonly SearchRow[],
    chosen: string | undefined,
): SearchRow | undefined => rows.find(({ id }) => id === chosen) ?? rows.at(-1);

/** The id of the row an Up or Down key moves to, or undefined for any other key. */
export const movedRow = (
    rows: readonly SearchRow[],
    chosen: string | undefined,
    key: string,
): string | undefined => {
    if (key !== "ArrowUp" && key !== "ArrowDown") return undefined;

    const current = highlightedRow(rows, chosen);
    const next = current && nextIndex(rows.indexOf(current), rows.length, key, "vertical");

    return next === undefined ? undefined : rows[next].id;
};

/** What a screen reader is told of the suggestions. */
export const countsText = ({ people, tags }: Pick<Suggestions, "people" | "tags">): string => {
    const counts = [
        people.length > 0 && counted(people.length, "person", "people"),
        tags.length > 0 && counted(tags.length, "tag"),
    ].filter(Boolean);

    return counts.length > 0 ? counts.join(", ") : "No people or tags";
};
