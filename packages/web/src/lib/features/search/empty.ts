/**
 * What the results say when they have nothing to show.
 * @module
 */
import SearchX from "@lucide/svelte/icons/search-x";
import type { Empty } from "../../ui/empty.ts";
import { quoted } from "../../ui/status/plain-text.ts";
import { findsPeople, type SearchText, TOO_SHORT } from "./query.ts";

/** What ends a list of results. */
export const NO_MORE = "No more results.";

/** What a list says when nothing of its kind matches `q`. */
export const noMatch = (kind: "people" | "posts" | "tags", q: string): Empty => ({
    icon: SearchX,
    title: `No ${kind} match ${quoted(q)}`,
});

/** What the list of people says when a search for `q`, read as `found`, found none. */
export const noPeople = (q: string, found: SearchText, signedIn: boolean): Empty =>
    findsPeople(found, signedIn) ? noMatch("people", q) : { icon: SearchX, title: TOO_SHORT };

/** What the results say when a search for `q`, read as `found`, found nothing of any kind. */
export const nothingFound = (q: string, found: SearchText, signedIn: boolean): Empty => {
    const typed = found.kind === "link" ? "link" : "spelling";
    const hint = findsPeople(found, signedIn)
        ? `Check the ${typed}, or paste a full address like @name@server.`
        : TOO_SHORT;

    return { icon: SearchX, title: `Nothing found for ${quoted(q)}`, hint };
};
