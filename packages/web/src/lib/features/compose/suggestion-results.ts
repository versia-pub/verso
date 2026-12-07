/**
 * Ties found suggestions to the match they were found for.
 * @module
 */
import type { SuggestionMatch } from "./editor/suggest.ts";
import type { Suggestion } from "./suggestions.ts";

/** A key that is the same for the same suggestion, so the list keeps its rows as results change. */
export const keyOf = (suggestion: Suggestion): string =>
    suggestion.kind === "account"
        ? `account:${suggestion.account.id}`
        : suggestion.kind === "hashtag"
        ? `hashtag:${suggestion.name}`
        : `emoji:${suggestion.shortcode}`;

/** The match a search was made for. */
export type SearchedMatch = Pick<SuggestionMatch, "kind" | "query" | "from">;

/** Suggestions with the match they were found for. */
export type Found = SearchedMatch & { readonly items: readonly Suggestion[] };

/** The suggestions in `found` if they were found for `match`, or none if the match has moved on. */
export const suggestionsFor = (
    found: Found | undefined,
    match: SearchedMatch | undefined,
): readonly Suggestion[] =>
    found !== undefined && match !== undefined && found.kind === match.kind &&
        found.query === match.query && found.from === match.from
        ? found.items
        : [];
